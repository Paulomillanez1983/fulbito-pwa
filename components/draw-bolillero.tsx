"use client";

import { useEffect, useRef } from "react";
import type { DrawResult } from "@/lib/draw";
import { loadThreeModule } from "@/lib/load-three-module";
import type { ArenaTeam } from "@/lib/types";

/**
 * El bolillero del sorteo, en su propio archivo.
 *
 * Es una pieza aparte dentro de la pantalla de inicio: un componente 3D (three.js, cargado
 * cuando hace falta) y cuatro ayudas puras que solo usa el sorteo. Adentro de
 * `arena-experience.tsx` empujaba el archivo contra su presupuesto de tamano, y no tenia por
 * que estar mezclado con el resto de la home.
 *
 * Exportado: lo usa el panel del sorteo (DrawLiveTeaser) para dibujar la maquina y para armar
 * la simulacion.
 */

export type DrawReveal = {
  team: DrawResult["teams"][number];
  destination: string;
  index: number;
  total: number;
} | null;

export function buildSimulatedDrawTeams(teams: ArenaTeam[], maxTeams: number) {
  const plannedCount = Math.max(4, maxTeams, teams.length);
  // El escudo va tal cual: para las bolillas de la simulacion alcanza, y la version "card" la
  // arma la pantalla (no esta disponible desde aca).
  const nextTeams = teams.map((team) => ({ ...team }));
  for (let index = nextTeams.length; index < plannedCount; index += 1) {
    const teamNumber = index + 1;
    nextTeams.push({
      id: `demo-team-${teamNumber}`,
      name: `Equipo demo ${String(teamNumber).padStart(2, "0")}`,
      slug: `equipo-demo-${teamNumber}`,
      short_name: `D${String(teamNumber).padStart(2, "0")}`,
      badge_url: null,
      primary_color: index % 2 === 0 ? "#34c9ff" : "#f1c75b",
      neighborhood: "Demo",
      home_venue_id: null,
      points: 0,
      played: 0,
      won: 0,
      drawn: 0,
      lost: 0,
      goalsFor: 0,
      goalsAgainst: 0,
      goalDiff: 0
    });
  }
  return nextTeams;
}

export function resolveDrawRoundLabel(teamTotal: number) {
  const size = Math.pow(2, Math.ceil(Math.log2(Math.max(2, teamTotal))));
  if (size >= 16) return "Octavos";
  if (size === 8) return "Cuartos";
  if (size === 4) return "Semis";
  return "Final";
}

export function resolveDrawDurationSeconds(teamTotal: number) {
  const total = Math.max(2, teamTotal || 0);
  return Math.max(35, Math.min(75, Math.round(24 + total * 2.1)));
}

export function findDrawDestination(draw: DrawResult, team: DrawResult["teams"][number]) {
  const group = draw.groups.find((item) => item.teams.some((groupTeam) => groupTeam.id === team.id));
  if (group) return `Grupo ${group.code}`;
  const bracketSlot = draw.bracket.find((slot) => slot.home === team.shortName || slot.away === team.shortName);
  if (bracketSlot) {
    const side = bracketSlot.home === team.shortName ? "local" : "visitante";
    return `${bracketSlot.label} / ${side}`;
  }
  return "Sin asignar";
}

export function DrawBolillero3D({ active, balls, currentBall, revealKey }: { active: boolean; balls: Array<{ id: string; shortName: string }>; currentBall: string; revealKey: string }) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const ballSignature = balls.map((ball) => `${ball.id}:${ball.shortName}`).join("|");

  useEffect(() => {
    let cancelled = false;
    let frame = 0;
    let cleanup = () => {};

    async function mountScene() {
      const mount = mountRef.current;
      if (!mount) return;
      const THREE = await loadThreeModule();
      if (cancelled || !mountRef.current) return;

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
      camera.position.set(0, 0.12, 4.2);

      const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "high-performance" });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.45));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      mount.appendChild(renderer.domElement);

      const geometries: import("three").BufferGeometry[] = [];
      const materials: import("three").Material[] = [];
      const textures: import("three").Texture[] = [];
      const addGeometry = <T extends import("three").BufferGeometry>(geometry: T) => {
        geometries.push(geometry);
        return geometry;
      };
      const addMaterial = <T extends import("three").Material>(material: T) => {
        materials.push(material);
        return material;
      };

      const makeBallTexture = (label: string, index: number) => {
        const canvas = document.createElement("canvas");
        canvas.width = 256;
        canvas.height = 256;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          const accent = ["#f0b73a", "#38d8ff", "#39df8a", "#f46a4d"][index % 4];
          const gradient = ctx.createRadialGradient(72, 54, 18, 128, 128, 132);
          gradient.addColorStop(0, "#ffffff");
          gradient.addColorStop(.28, "#fff5c9");
          gradient.addColorStop(.7, accent);
          gradient.addColorStop(1, "#5c3307");
          ctx.fillStyle = gradient;
          ctx.beginPath();
          ctx.arc(128, 128, 120, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = "rgba(6, 15, 22, .42)";
          ctx.lineWidth = 10;
          ctx.stroke();
          ctx.fillStyle = "rgba(5, 14, 20, .82)";
          ctx.beginPath();
          ctx.roundRect(50, 94, 156, 68, 28);
          ctx.fill();
          ctx.strokeStyle = "rgba(255,255,255,.54)";
          ctx.lineWidth = 4;
          ctx.stroke();
          ctx.fillStyle = "#fff7c7";
          ctx.font = "900 42px system-ui, sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(label.slice(0, 3).toUpperCase(), 128, 128, 136);
        }
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = 2;
        textures.push(texture);
        return texture;
      };

      const root = new THREE.Group();
      scene.add(root);

      const glassMaterial = addMaterial(new THREE.MeshPhysicalMaterial({
        color: 0xd9fbff,
        roughness: 0.04,
        metalness: 0,
        transmission: 0.42,
        transparent: true,
        opacity: 0.24,
        clearcoat: 1,
        clearcoatRoughness: 0.04,
        depthWrite: false
      }));
      const glass = new THREE.Mesh(addGeometry(new THREE.SphereGeometry(1.18, 64, 48)), glassMaterial);
      root.add(glass);

      const rimMaterial = addMaterial(new THREE.MeshPhysicalMaterial({ color: 0xd7a536, roughness: 0.18, metalness: 0.74, clearcoat: 0.8 }));
      const innerRing = new THREE.Mesh(addGeometry(new THREE.TorusGeometry(1.19, 0.024, 10, 96)), rimMaterial);
      innerRing.rotation.x = Math.PI / 2;
      root.add(innerRing);
      const outerRing = new THREE.Mesh(addGeometry(new THREE.TorusGeometry(1.02, 0.018, 10, 96)), rimMaterial);
      outerRing.rotation.y = Math.PI / 2;
      root.add(outerRing);

      const visibleBalls = (balls.length ? balls : [{ id: "FA", shortName: "FA" }]).slice(0, 14);
      const ballMeshes = visibleBalls.map((ball, index) => {
        const material = addMaterial(new THREE.MeshPhysicalMaterial({
          map: makeBallTexture(ball.shortName, index),
          roughness: 0.28,
          metalness: 0.05,
          clearcoat: 0.72,
          clearcoatRoughness: 0.08
        }));
        const mesh = new THREE.Mesh(addGeometry(new THREE.SphereGeometry(0.165, 32, 24)), material);
        const angle = (index / visibleBalls.length) * Math.PI * 2;
        mesh.position.set(Math.cos(angle) * 0.64, Math.sin(angle * 1.7) * 0.42, Math.sin(angle) * 0.5);
        mesh.userData.angle = angle;
        mesh.userData.speed = 0.55 + (index % 5) * 0.045;
        root.add(mesh);
        return mesh;
      });

      const exitMaterial = addMaterial(new THREE.MeshPhysicalMaterial({
        map: makeBallTexture(currentBall || "FA", 99),
        roughness: 0.25,
        metalness: 0.04,
        clearcoat: 0.82,
        clearcoatRoughness: 0.06
      }));
      const exitBall = new THREE.Mesh(addGeometry(new THREE.SphereGeometry(0.2, 36, 28)), exitMaterial);
      exitBall.visible = false;
      scene.add(exitBall);

      const baseMaterial = addMaterial(new THREE.MeshPhysicalMaterial({ color: 0x07111a, roughness: 0.32, metalness: 0.48, clearcoat: 0.7 }));
      const base = new THREE.Mesh(addGeometry(new THREE.CylinderGeometry(0.96, 1.16, 0.18, 64)), baseMaterial);
      base.position.set(0, -1.25, 0);
      base.scale.z = 0.46;
      scene.add(base);
      const tube = new THREE.Mesh(addGeometry(new THREE.CylinderGeometry(0.048, 0.048, 0.78, 24)), glassMaterial);
      tube.position.set(1.2, -0.36, 0.16);
      tube.rotation.z = Math.PI / 2.8;
      tube.rotation.y = Math.PI / 2;
      scene.add(tube);

      const rimLight = new THREE.DirectionalLight(0x66f3ff, 2.15);
      rimLight.position.set(-2.4, 1.8, 3.2);
      scene.add(rimLight);
      const keyLight = new THREE.DirectionalLight(0xffdf84, 2.35);
      keyLight.position.set(2.2, 2.4, 3.6);
      scene.add(keyLight);
      scene.add(new THREE.AmbientLight(0xffffff, 0.72));
      const glow = new THREE.PointLight(0xffd56a, 1.2, 4.8);
      glow.position.set(0.2, 0.2, 2.1);
      scene.add(glow);

      const resize = () => {
        const rect = mount.getBoundingClientRect();
        const width = Math.max(180, Math.round(rect.width || mount.clientWidth || 220));
        const height = Math.max(180, Math.round(rect.height || mount.clientHeight || width));
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        renderer.render(scene, camera);
      };
      resize();
      const observer = new ResizeObserver(resize);
      observer.observe(mount);
      const revealStartedAt = currentBall ? performance.now() : 0;

      const animate = () => {
        if (cancelled) return;
        if (!active && !currentBall) {
          renderer.render(scene, camera);
          return;
        }
        frame = window.requestAnimationFrame(animate);
        const now = performance.now();
        root.rotation.y += active ? 0.0085 : 0;
        root.rotation.x = -0.04 + Math.sin(now * 0.001) * 0.025;
        ballMeshes.forEach((mesh, index) => {
          const angle = Number(mesh.userData.angle) + now * 0.001 * Number(mesh.userData.speed);
          mesh.position.x = Math.cos(angle) * (0.5 + (index % 3) * 0.06);
          mesh.position.y = Math.sin(angle * 1.42 + index) * 0.44;
          mesh.position.z = Math.sin(angle) * 0.48;
          mesh.rotation.x += 0.028;
          mesh.rotation.y += 0.02;
        });
        if (currentBall && revealStartedAt) {
          const progress = Math.min(1, (now - revealStartedAt) / 1050);
          exitBall.visible = progress < 1;
          if (exitBall.visible) {
            exitBall.position.set(0.78 + progress * 0.82, -0.24 - progress * 0.36, 0.18 + progress * 0.04);
            exitBall.scale.setScalar(0.75 + Math.sin(progress * Math.PI) * 0.34);
            exitBall.rotation.x += 0.04;
            exitBall.rotation.y += 0.055;
          }
        }
        renderer.render(scene, camera);
      };
      animate();

      cleanup = () => {
        cancelled = true;
        window.cancelAnimationFrame(frame);
        observer.disconnect();
        geometries.forEach((geometry) => geometry.dispose());
        materials.forEach((material) => material.dispose());
        textures.forEach((texture) => texture.dispose());
        renderer.dispose();
        renderer.domElement.remove();
      };
    }

    mountScene();
    return () => cleanup();
  }, [active, ballSignature, currentBall, revealKey]);

  return <div className="draw-bolillero3d" ref={mountRef} />;
}
