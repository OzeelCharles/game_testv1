// Un ouvrier de compression : reçoit une image, rend les blocs prêts pour la carte graphique.
import { preparer } from './compress.js';
onmessage = async ({ data: { id, blob, o } }) => { try { const r = await preparer(blob, o); postMessage({ id, r }, r.mips.map(m => m.data.buffer)); } catch (e) { postMessage({ id, e: String(e?.message || e) }); } };
