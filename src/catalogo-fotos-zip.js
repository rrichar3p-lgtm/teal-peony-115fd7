import { Zip, ZipPassThrough } from 'fflate';

export async function zipPhotos(files, signal) {
  const parts = [];
  const names = new Set();
  let error;
  const zip = new Zip((failure, chunk) => {
    if (failure) error = failure;
    else parts.push(chunk);
  });

  for await (const file of files) {
    signal.throwIfAborted();
    let name = file.name;
    let ordinal = 2;
    while (names.has(name)) name = `${ordinal++}-${file.name}`;
    names.add(name);
    const entry = new ZipPassThrough(name);
    zip.add(entry);
    entry.push(new Uint8Array(await file.arrayBuffer()), true);
    if (error) throw error;
  }

  signal.throwIfAborted();
  zip.end();
  if (error) throw error;
  return new Blob(parts, { type: 'application/zip' });
}
