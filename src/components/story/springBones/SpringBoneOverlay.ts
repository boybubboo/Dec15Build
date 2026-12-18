import * as THREE from 'three';
import type { StorySpringBoneChain } from '../../../types/maker';

export interface SpringJointHandleMeta {
  isSpringJointHandle: true;
  charId: string;
  chainId: string;
  jointIndex: number;
}

/**
 * Lightweight, always-on-top (X-ray) debug overlay for Spring Bone chains + live drawing stroke.
 * Root joint = distinct orange cube; intermediate & tip joints = clickable/draggable cyan spheres;
 * connected by glowing bone lines.
 */
export class SpringBoneOverlayManager {
  public readonly rootGroup = new THREE.Group();
  private readonly chainsGroup = new THREE.Group();
  private readonly drawPreviewLine: THREE.Line;
  private readonly drawPreviewMat: THREE.LineBasicMaterial;
  private readonly rootGeom = new THREE.BoxGeometry(0.068, 0.068, 0.068);
  private readonly jointGeom = new THREE.SphereGeometry(0.036, 12, 10);
  private readonly rootMat = new THREE.MeshBasicMaterial({
    color: 0xf97316,
    depthTest: false,
    transparent: true,
    opacity: 0.96,
  });
  private readonly jointMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    depthTest: false,
    transparent: true,
    opacity: 0.92,
  });
  private readonly selectedJointMat = new THREE.MeshBasicMaterial({
    color: 0xf3c454,
    depthTest: false,
    transparent: true,
    opacity: 1.0,
  });
  private readonly lineMat = new THREE.LineBasicMaterial({
    color: 0x38bdf8,
    depthTest: false,
    transparent: true,
    opacity: 0.92,
  });
  private readonly selectedLineMat = new THREE.LineBasicMaterial({
    color: 0xf3c454,
    depthTest: false,
    transparent: true,
    opacity: 1.0,
  });

  private chainMeshes = new Map<
    string,
    {
      group: THREE.Group;
      handles: THREE.Mesh[];
      line: THREE.Line;
      jointCount: number;
    }
  >();

  constructor() {
    this.rootGroup.name = 'SpringBoneOverlayRoot';
    this.rootGroup.userData.isSpringOverlay = true;
    this.chainsGroup.userData.isSpringOverlay = true;
    this.rootGroup.add(this.chainsGroup);

    this.drawPreviewMat = new THREE.LineBasicMaterial({
      color: 0xf3c454,
      depthTest: false,
      transparent: true,
      opacity: 1.0,
    });
    const previewGeom = new THREE.BufferGeometry();
    this.drawPreviewLine = new THREE.Line(previewGeom, this.drawPreviewMat);
    this.drawPreviewLine.visible = false;
    this.drawPreviewLine.renderOrder = 995;
    this.drawPreviewLine.userData.isSpringOverlay = true;
    this.rootGroup.add(this.drawPreviewLine);
  }

  public setDrawPreviewPoints(worldPoints: THREE.Vector3[]): void {
    if (worldPoints.length < 2) {
      this.drawPreviewLine.visible = false;
      return;
    }
    this.drawPreviewLine.geometry.dispose();
    this.drawPreviewLine.geometry = new THREE.BufferGeometry().setFromPoints(worldPoints);
    this.drawPreviewLine.visible = true;
  }

  public getAllHandleMeshes(): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    this.chainMeshes.forEach((entry) => {
      if (entry.group.visible) {
        out.push(...entry.handles);
      }
    });
    return out;
  }

  public syncChains(
    entries: {
      charId: string;
      chain: StorySpringBoneChain;
      worldPositions: THREE.Vector3[];
      isSelectedChain: boolean;
      selectedJointIndex: number | null;
    }[],
    showOverlays: boolean
  ): void {
    this.chainsGroup.visible = showOverlays;
    if (!showOverlays) return;

    const activeKeys = new Set<string>();

    for (const item of entries) {
      const { charId, chain, worldPositions, isSelectedChain, selectedJointIndex } = item;
      const key = `${charId}:${chain.id}`;
      activeKeys.add(key);

      if (!chain.visible || worldPositions.length < 2) {
        const existing = this.chainMeshes.get(key);
        if (existing) existing.group.visible = false;
        continue;
      }

      let built = this.chainMeshes.get(key);
      if (!built || built.jointCount !== worldPositions.length) {
        if (built) {
          this.chainsGroup.remove(built.group);
          built.line.geometry.dispose();
        }
        const grp = new THREE.Group();
        grp.userData.isSpringOverlay = true;
        const handles: THREE.Mesh[] = [];
        for (let i = 0; i < worldPositions.length; i++) {
          const mesh = new THREE.Mesh(
            i === 0 ? this.rootGeom : this.jointGeom,
            i === 0 ? this.rootMat : this.jointMat
          );
          mesh.renderOrder = 960;
          const meta: SpringJointHandleMeta = {
            isSpringJointHandle: true,
            charId,
            chainId: chain.id,
            jointIndex: i,
          };
          mesh.userData = { ...meta, isSpringOverlay: true };
          grp.add(mesh);
          handles.push(mesh);
        }
        const lineGeom = new THREE.BufferGeometry().setFromPoints(worldPositions);
        const line = new THREE.Line(lineGeom, isSelectedChain ? this.selectedLineMat : this.lineMat);
        line.renderOrder = 955;
        line.userData.isSpringOverlay = true;
        grp.add(line);
        this.chainsGroup.add(grp);
        built = { group: grp, handles, line, jointCount: worldPositions.length };
        this.chainMeshes.set(key, built);
      }

      built.group.visible = true;
      built.line.material = isSelectedChain ? this.selectedLineMat : this.lineMat;

      const posAttr = built.line.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < worldPositions.length; i++) {
        const wp = worldPositions[i];
        const h = built.handles[i];
        h.position.copy(wp);
        if (i === 0) {
          h.material =
            isSelectedChain && selectedJointIndex === 0 ? this.selectedJointMat : this.rootMat;
        } else {
          h.material =
            isSelectedChain && selectedJointIndex === i ? this.selectedJointMat : this.jointMat;
        }
        posAttr.setXYZ(i, wp.x, wp.y, wp.z);
      }
      posAttr.needsUpdate = true;
    }

    for (const [k, entry] of Array.from(this.chainMeshes.entries())) {
      if (!activeKeys.has(k)) {
        this.chainsGroup.remove(entry.group);
        entry.line.geometry.dispose();
        this.chainMeshes.delete(k);
      }
    }
  }

  public dispose(): void {
    this.chainMeshes.forEach((entry) => {
      entry.line.geometry.dispose();
    });
    this.chainMeshes.clear();
    this.drawPreviewLine.geometry.dispose();
    this.rootGeom.dispose();
    this.jointGeom.dispose();
    this.rootMat.dispose();
    this.jointMat.dispose();
    this.selectedJointMat.dispose();
    this.lineMat.dispose();
    this.selectedLineMat.dispose();
    this.drawPreviewMat.dispose();
  }
}
