// Placeholder until the final model arrives.
import { CatmullRomCurve3, CircleGeometry, ExtrudeGeometry, Group, LatheGeometry, Mesh, Shape, Vector2, Vector3 } from 'three';
import { platinumMaterial, strapMaterial } from '../materials.js';
export function buildWatch({ face }) {
  const profile = [[0.44, 0.1], [0.472, 0.108], [0.5, 0.1], [0.512, 0.078], [0.512, 0.052], [0.528, 0.044], [0.536, 0.02], [0.536, -0.05], [0.516, -0.088], [0.44, -0.108], [0.001, -0.112]];
  const body = new LatheGeometry(profile.map(([r, z]) => new Vector2(r, z)), 96); body.rotateX(Math.PI / 2);
  const strapOf = (direction) => { const w = 0.4; const s = new Shape(); s.moveTo(-w / 2, -0.028); s.lineTo(w / 2, -0.028); s.lineTo(w / 2, 0.028); s.lineTo(-w / 2, 0.028); const path = new CatmullRomCurve3([[0, 0.44, -0.02], [0, 0.62, -0.05], [0, 0.86, -0.2], [0, 1.0, -0.5], [0, 0.98, -0.86], [0, 0.8, -1.16]].map(([x, y, z]) => new Vector3(x, y * direction, z))); return new ExtrudeGeometry(s, { steps: 40, extrudePath: path }); };
  const strap = strapMaterial();
  const glass = new Mesh(new CircleGeometry(0.474, 72), face); glass.position.z = 0.1;
  return { group: new Group().add(new Mesh(body, platinumMaterial({ pillow: [0, 0] })), glass, new Mesh(strapOf(1), strap), new Mesh(strapOf(-1), strap)), glass, bezel: null, setPresence() {} };
}
