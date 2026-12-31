// Draws every tree at its mapped place: branches and leaves close to the camera, two crossed pictures of a tree further away.
import { DoubleSide, InstancedMesh, Matrix4, MeshLambertMaterial, Quaternion, Vector3 } from 'three';
import { inAir } from './air.js';

// A tree is drawn in detail up to this many times its height away.
const DetailReach = 8;
// The list of close trees is made again whenever the camera has moved this far, in metres.
const Refresh = 6;
const MostCloseTrees = 300;
// Trees up to this far beyond the edge of the map are mirrored, like the ground there.
const MirrorDepth = 450;
const Up = new Vector3(0, 1, 0);

export class Trees {
  seenFrom = new Vector3(Infinity, 0, 0);

  /**
   * @param lists  for each kind of tree: metres east, height of the ground, metres south, crown radius, height and turn of each tree
   * @param shapes for each kind { near, far }: geometry with a crown radius and a height of 1
   */
  constructor(scene, place, lists, shapes, { foliage, foliage_mask: mask }) {
    const near = leafMaterial(foliage, mask, true), far = leafMaterial(foliage, mask, false);
    this.kinds = Object.entries(lists).map(([kind, numbers]) => {
      const trees = [...readTrees(numbers)], all = [...trees, ...mirrored(trees, place)];
      const pictures = new InstancedMesh(shapes[kind].far, far, all.length);
      all.forEach(({ matrix }, i) => pictures.setMatrixAt(i, matrix));
      const close = new InstancedMesh(shapes[kind].near, near, MostCloseTrees);
      close.castShadow = close.receiveShadow = true;
      for (const mesh of [pictures, close]) {
        mesh.name = kind;
        // They are all around the camera.
        mesh.frustumCulled = false;
        scene.add(mesh);
      }

      return { all, close };
    });
  }

  update(eye) {
    if (eye.distanceTo(this.seenFrom) < Refresh) return;
    this.seenFrom.copy(eye);
    for (const { all, close } of this.kinds) {
      let count = 0;
      for (const { x, y, z, height, matrix } of all) {
        const reach = height * DetailReach + Refresh;
        if (Math.abs(x - eye.x) > reach || Math.abs(z - eye.z) > reach || Math.hypot(x - eye.x, y - eye.y, z - eye.z) > reach) continue;
        if (count < MostCloseTrees) close.setMatrixAt(count++, matrix);
      }

      close.count = count;
      close.visible = count > 0;
      close.instanceMatrix.needsUpdate = true;
    }
  }
}

function* readTrees(numbers) {
  const turn = new Quaternion();
  for (let i = 0; i < numbers.length; i += 6) {
    const [x, y, z, crown, height, angle] = numbers.slice(i, i + 6);
    yield { x, y, z, height, matrix: new Matrix4().compose(new Vector3(x, y, z), turn.setFromAxisAngle(Up, angle), new Vector3(crown, height, crown)) };
  }
}

/** See mirrorBeyondEdges in world.js. */
function* mirrored(trees, { west, east, south, north }) {
  for (const { x, y, z, height, matrix } of trees) {
    const flippedX = x - west < MirrorDepth ? 2 * west - x : east - x < MirrorDepth ? 2 * east - x : null;
    const flippedZ = z + north < MirrorDepth ? -2 * north - z : -south - z < MirrorDepth ? -2 * south - z : null;
    for (const [mx, mz] of [[flippedX, z], [x, flippedZ], [flippedX, flippedZ]]) {
      if (mx !== null && mz !== null) yield { x: mx, y, z: mz, height, matrix: matrix.clone().setPosition(mx, y, mz) };
    }
  }
}

/** Leaves with holes between them. Each tree is hidden either in the detailed or in the simple version, depending on how far it is away. */
function leafMaterial(map, mask, isNear) {
  // three.js would use the same program for both if they had the same name.
  return inAir(new MeshLambertMaterial({ map, alphaMap: mask, alphaTest: 0.4, alphaToCoverage: true, side: DoubleSide }), { kind: isNear ? 'near leaves' : 'far leaves', wetting: 0.2, change(shader) {
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
float away = distance(cameraPosition, instanceMatrix[3].xyz) / length(instanceMatrix[1].xyz);
if (away ${isNear ? '>=' : '<'} ${DetailReach.toFixed(1)}) transformed *= 0.0;`);
    shader.fragmentShader = shader.fragmentShader
      // Small versions of the picture lose their thin parts. This gives them back, so that trees do not get thinner far away.
      .replace('#include <alphamap_fragment>', `vec2 texel = vAlphaMapUv * ${mask.image.width.toFixed(1)};
float shrink = max(0.0, 0.5 * log2(max(dot(dFdx(texel), dFdx(texel)), dot(dFdy(texel), dFdy(texel)))));
// Seen from its edge, a picture would smear into a line. A tree close by has enough others.
float facing = abs(dot(normalize(vViewPosition), normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)))));
diffuseColor.a *= texture2D(alphaMap, vAlphaMapUv).g * (1.0 + 0.25 * shrink);
// Leaves never hang between the camera and the player. The bark, lower right in the picture, stays.
if (vAlphaMapUv.x < 0.5 || vAlphaMapUv.y > 0.25) diffuseColor.a *= smoothstep(${isNear ? '0.35, 0.6' : '0.04, 0.2'}, facing) * smoothstep(2.4, 3.4, length(vViewPosition));`)
      // Both sides of a leaf are lit as part of a round crown.
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0;\nvec3 normal = normalize(vNormal);');
  } });
}
