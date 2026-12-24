// Save a file made in the browser or returned by an Edge Function (the payment CSV)
export function download(file: { name: string; mime: string; content: string }) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([file.content], { type: file.mime }));
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
