// A compact disc, true to scale: see DISC for its measures. It lies in the plane of a cover.
import { CylinderGeometry, Group, Mesh, RingGeometry } from 'three';
import { DISC, MM } from '../geometry.js';
import { discClearMaterial, discMaterial, platinumMaterial } from '../materials.js';

const SEGMENTS = 128;

export function buildDisc() {
  const disc = new Group();
  const silver = new Mesh(new RingGeometry(DISC.silver * MM, DISC.silverEnd * MM, SEGMENTS, 1), discMaterial());
  const plastic = new Mesh(new RingGeometry(DISC.hole * MM, DISC.edge * MM, SEGMENTS, 1), discClearMaterial());
  // Turned to its edge the disc is a line of light, so the rim has a body.
  const rim = new Mesh(new CylinderGeometry(DISC.edge * MM, DISC.edge * MM, DISC.thickness * MM, SEGMENTS, 1, true), platinumMaterial({ tone: 1.3, pillow: [0, 0] }));
  rim.rotation.x = Math.PI / 2;
  disc.add(silver, plastic, rim);
  return disc;
}
