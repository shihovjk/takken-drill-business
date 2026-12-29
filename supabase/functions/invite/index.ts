// Inviting employees, joining a company, and removing employees who leave.
//   { action: "create", email, name, department?, employeeNo?, role? } (admin): emails the link to join
//   { action: "remove", id }                           (admin): deletes their study data, keeps paid awards
//   { action: "accept", token }                         (the invited user, after signing in)
import { cleanEmployeeNo } from "../_shared/core/payout.ts";
import { caller, HttpError, serve } from "../_shared/http.ts";
import { sendMail } from "../_shared/mail.ts";
import { syncHeadcount } from "../_shared/stripe.ts";

serve(async (req, body, db) => {
  const taken = async (companyId: string, employeeNo: string, exceptUser?: string) => {
    let q = db.from("company_members").select("user_id").eq("company_id", companyId).eq("employee_no", employeeNo);
    if (exceptUser) q = q.neq("user_id", exceptUser);
    const { data, error } = await q.limit(1);
    if (error) throw error;
    return data.length > 0;
  };

  if (body.action === "create") {
    const me = await caller(req, db, "admin");
    const email = String(body.email ?? "").trim().toLowerCase();
    const name = String(body.name ?? "").trim().slice(0, 100);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !name) throw new HttpError(400, "email and name are required");
    const employeeNo = cleanEmployeeNo(body.employeeNo) || null;
    if (employeeNo && await taken(me.companyId, employeeNo)) throw new HttpError(409, "employee number already used");
    const { data: inv, error } = await db.from("invitations").insert({
      company_id: me.companyId, email, display_name: name, department: String(body.department ?? "").slice(0, 100) || null, employee_no: employeeNo,
      role: body.role === "admin" ? "admin" : "employee", created_by: me.userId,
    }).select("token").single();
    if (error) throw error;
    const site = Deno.env.get("SITE_URL") ?? "http://localhost:5180";
    const link = `${site}/?invite=${inv.token}`;
    const { data: company } = await db.from("companies").select("name").eq("id", me.companyId).single();
    // The link does not sign anyone in: joining needs a sign-in with the invited address (see accept)
    const emailed = await sendMail(email, `${company?.name ?? "会社"} から「宅建過去問ドリル」への招待`, [
      `${name} 様`, "",
      `${company?.name ?? "会社"} から、宅建の過去問ドリルに招待されました。`,
      "次のリンクを開いて、このメールが届いたアドレスでログインしてください（14日間有効）。",
      "", link, "",
      "・Googleアカウントのアドレスなら「Googleでログイン」、それ以外の方はメールで届く確認コードで入れます。",
      "・パスワードを決める必要はありません。",
      "", "心当たりがないときは、このメールは無視してください。",
    ]).then(() => true, (e) => { console.error("invite mail", e); return false; });
    return { link, emailed };
  }

  if (body.action === "remove") {
    const me = await caller(req, db, "admin");
    const { data, error } = await db.rpc("remove_employee", { cid: me.companyId, uid: String(body.id ?? "") });
    if (error) throw error;
    if (data !== "removed") throw new HttpError(data === "unpaid award" ? 409 : 404, data);
    await syncHeadcount(db, me.companyId);
    return {};
  }

  if (body.action === "accept") {
    const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
    const { data: { user } } = await db.auth.getUser(jwt);
    if (!user) throw new HttpError(401, "login");
    const { data: inv } = await db.from("invitations").select("*").eq("token", String(body.token ?? "")).is("accepted_at", null).maybeSingle();
    if (!inv || new Date(inv.expires_at) < new Date()) throw new HttpError(404, "invitation not found or expired");
    if (inv.email !== user.email?.toLowerCase()) throw new HttpError(403, "this invitation is for another email address");
    // If someone else was given the number since the invitation, join without it; the admin can set it later
    const no = inv.employee_no && !(await taken(inv.company_id, inv.employee_no, user.id)) ? { employee_no: inv.employee_no } : {};
    const { error } = await db.from("company_members").upsert({ company_id: inv.company_id, user_id: user.id, role: inv.role, display_name: inv.display_name, department: inv.department, ...no });
    if (error) throw error;
    await db.from("invitations").update({ accepted_at: new Date().toISOString() }).eq("id", inv.id);
    await syncHeadcount(db, inv.company_id);
    return { companyId: inv.company_id };
  }
  throw new HttpError(400, "action");
});
