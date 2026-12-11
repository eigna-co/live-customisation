export async function snapshotDigest(columns, records) {
  const ordered = [...records].sort((a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const values = ordered.map(row => [row.id, columns.map(column => row.fields[column.id] ?? null)]);
  const bytes = new TextEncoder().encode(JSON.stringify([columns, values]));
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2,'0')).join('');
}
