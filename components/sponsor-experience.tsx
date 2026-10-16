"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { ExternalLink, Globe2, Megaphone, X } from "lucide-react";
import { isSponsorSoundVariant } from "@/lib/ad-sounds";
import { loadThreeModule } from "@/lib/load-three-module";
import type { AdCampaign } from "@/lib/types";
import { fulbitoYouTubeSubscribeUrl as fulbitoLiveChannelUrl } from "@/lib/live-channels";

// La direccion del canal vive en lib/live-channels.ts

async function getBrowserSupabaseClient() {
  const { createSupabaseBrowserClient } = await import("@/lib/supabase/browser");
  return createSupabaseBrowserClient();
}

function YouTubeLogo({ size = 22 }: { size?: number }) {
  return (
    <svg aria-hidden="true" className="youtube-logo" height={size} viewBox="0 0 28 20" width={Math.round(size * 1.4)}>
      <path d="M27.4 3.1A3.5 3.5 0 0 0 25 .6C22.8 0 14 0 14 0S5.2 0 3 .6A3.5 3.5 0 0 0 .6 3.1 36.5 36.5 0 0 0 0 10a36.5 36.5 0 0 0 .6 6.9A3.5 3.5 0 0 0 3 19.4c2.2.6 11 .6 11 .6s8.8 0 11-.6a3.5 3.5 0 0 0 2.4-2.5A36.5 36.5 0 0 0 28 10a36.5 36.5 0 0 0-.6-6.9Z" fill="#ff0033" />
      <path d="M11.2 14.3V5.7L18.5 10l-7.3 4.3Z" fill="#fff" />
    </svg>
  );
}

function AdBoardItem({ campaign }: { campaign: AdCampaign }) {
  const isYouTube = /youtube|youtu\.be/i.test(`${campaign.target_url ?? ""} ${campaign.advertiser_name} ${campaign.headline}`);
  const targetKind = sponsorTargetKind(campaign.target_url);
  const targetLabel = sponsorTargetLabel(targetKind);
  const hasLogo = Boolean(campaign.logo_url || isYouTube);
  const ledText = `${campaign.headline} ${campaign.body ?? ""}`.trim();
  const shouldScroll = ledText.length > 24;
  /*
   * `soloVisual` (16/10/2026). Cuando la leyenda pasa los 24 caracteres el tablero se vuelve marquee y
   * el mensaje se renderiza DOS veces: el original y la copia del bucle, para que el CSS no muestre el
   * corte. Esa copia no aporta informacion -es la misma leyenda- y sin `aria-hidden` el lector de
   * pantalla la lee igual: el mismo aviso, dos veces por tablero, y la calle de tableros repite el aviso
   * en varios. Se marca la COPIA, nunca el original: el original sigue siendo el contenido anunciado.
   */
  const renderMessage = (suffix: string, soloVisual = false) => (
    <span
      aria-hidden={soloVisual ? "true" : undefined}
      className="arena-ad-board__message"
      key={`${campaign.id}-${suffix}`}
    >
      <b>{campaign.headline}</b>
      {campaign.body ? <small>{campaign.body}</small> : null}
    </span>
  );
  return (
    <span className={`arena-ad-board arena-ad-board--${targetKind} ${hasLogo ? "arena-ad-board--with-logo" : ""} ${shouldScroll ? "is-marquee" : ""}`}>
      <span className="arena-ad-board__edge" />
      <span className="arena-ad-board__signal" />
      {hasLogo ? (
        <span className="arena-ad-board__icon">
          {campaign.logo_url ? <img alt="" src={campaign.logo_url} /> : <YouTubeLogo size={22} />}
        </span>
      ) : null}
      <span className="arena-ad-board__tag">{targetLabel}</span>
      <span className="arena-ad-board__viewport">
        <span className="arena-ad-board__track">
          {renderMessage("primary")}
          {shouldScroll ? (
            <>
              <i aria-hidden="true">/</i>
              {renderMessage("loop", true)}
            </>
          ) : null}
        </span>
      </span>
    </span>
  );
}

export function ArenaAdBoards({ campaigns }: { campaigns: AdCampaign[] }) {
  const fallbackCampaigns = useMemo<AdCampaign[]>(() => [
    {
      id: "fallback-fulbito-tv",
      created_by: null,
      approved_by: null,
      advertiser_name: "Fulbito TV",
      headline: "Segui Fulbito TV",
      body: "Sorteos en vivo",
      logo_url: null,
      target_url: fulbitoLiveChannelUrl,
      placement: "arena_led",
      scope: "national",
      latitude: null,
      longitude: null,
      radius_km: 50,
      status: "active",
      starts_at: new Date().toISOString(),
      ends_at: null,
      sort_order: 1,
      splash_enabled: true,
      splash_cta_label: "Abrir canal",
      splash_close_after_seconds: 5,
      splash_frequency_hours: 12,
      splash_creative_url: null,
      splash_creative_scale: 1,
      splash_creative_animation: "stadium_bounce",
      splash_sound_variant: "stadium_whistle",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    },
    {
      id: "fallback-fulbito-live",
      created_by: null,
      approved_by: null,
      advertiser_name: "Fulbito Live",
      headline: "Fulbito Live",
      body: "Vivos y finales",
      logo_url: null,
      target_url: fulbitoLiveChannelUrl,
      placement: "arena_led",
      scope: "national",
      latitude: null,
      longitude: null,
      radius_km: 50,
      status: "active",
      starts_at: new Date().toISOString(),
      ends_at: null,
      sort_order: 2,
      splash_enabled: false,
      splash_cta_label: "Ver sponsor",
      splash_close_after_seconds: 5,
      splash_frequency_hours: 12,
      splash_creative_url: null,
      splash_creative_scale: 1,
      splash_creative_animation: "stadium_bounce",
      splash_sound_variant: "stadium_whistle",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    }
  ], []);
  const ledCampaigns = useMemo(() => campaigns.filter((campaign) => campaign.placement !== "sponsor_splash"), [campaigns]);
  const visibleCampaigns = useMemo(() => ledCampaigns.length ? ledCampaigns : fallbackCampaigns, [fallbackCampaigns, ledCampaigns]);
  const repeatedCampaigns = useMemo(() => [...visibleCampaigns, ...visibleCampaigns, ...visibleCampaigns, ...visibleCampaigns], [visibleCampaigns]);
  const impressionKey = useMemo(() => visibleCampaigns
    .filter((campaign) => !campaign.id.startsWith("fallback-"))
    .map((campaign) => campaign.id)
    .sort()
    .join("|"), [visibleCampaigns]);

  useEffect(() => {
    const campaignsToLog = visibleCampaigns.filter((campaign) => !campaign.id.startsWith("fallback-"));
    if (!campaignsToLog.length) return;
    const sessionKey = "fulbito:arena-led-impressions";
    const loggedIds = new Set((window.sessionStorage.getItem(sessionKey) ?? "").split("|").filter(Boolean));
    const pending = campaignsToLog.filter((campaign) => !loggedIds.has(campaign.id));
    if (!pending.length) return;

    const anonId = getSponsorDeviceId();
    const rows = pending.map((campaign) => ({
      campaign_id: campaign.id,
      anon_id: anonId,
      event_type: "impression",
      placement: "arena_led",
      source_path: `${window.location.pathname}${window.location.search}`,
      metadata: {
        advertiserName: campaign.advertiser_name,
        headline: campaign.headline,
        board: "stadium_led"
      }
    }));
    pending.forEach((campaign) => loggedIds.add(campaign.id));
    window.sessionStorage.setItem(sessionKey, Array.from(loggedIds).join("|"));
    void (async () => {
      try {
        const supabase = await getBrowserSupabaseClient();
        await supabase.from("ad_campaign_events").insert(rows);
      } catch {
        // LED metrics must never block navigation or rendering.
      }
    })();
  }, [impressionKey, visibleCampaigns]);

  return (
    <div aria-hidden="true" className="arena-ad-boards">
      <div className="arena-ad-boards__truss" />
      <div className="arena-ad-boards__rail" />
      <div className="arena-ad-boards__glow" />
      <div className="arena-ad-boards__lane arena-ad-boards__lane--front">
        {repeatedCampaigns.map((campaign, index) => <AdBoardItem campaign={campaign} key={`${campaign.id}-${index}`} />)}
      </div>
      <div className="arena-ad-boards__glass" />
      <div className="arena-ad-boards__reflection" />
    </div>
  );
}

function getSponsorDeviceId() {
  const key = "fulbito:sponsor-device-id";
  const existing = window.localStorage.getItem(key);
  if (existing) return existing;
  const next = `device-${crypto.randomUUID()}`;
  window.localStorage.setItem(key, next);
  return next;
}

function canShowSponsorSplash(campaign: AdCampaign, userKey: string) {
  const frequencyHours = campaign.splash_frequency_hours ?? 12;
  if (frequencyHours <= 0) return true;
  const raw = window.localStorage.getItem(`fulbito:sponsor-splash:${userKey}:${campaign.id}`);
  if (!raw) return true;
  const lastShownAt = Number(raw);
  if (!Number.isFinite(lastShownAt)) return true;
  return Date.now() - lastShownAt >= frequencyHours * 60 * 60 * 1000;
}

function markSponsorSplashShown(campaign: AdCampaign, userKey: string) {
  window.localStorage.setItem(`fulbito:sponsor-splash:${userKey}:${campaign.id}`, String(Date.now()));
}

function shuffleSponsorIds(ids: string[], avoidFirstId?: string | null) {
  const queue = [...ids];
  for (let index = queue.length - 1; index > 0; index -= 1) {
    const randomIndex = Math.floor(Math.random() * (index + 1));
    [queue[index], queue[randomIndex]] = [queue[randomIndex], queue[index]];
  }
  if (queue.length > 1 && avoidFirstId && queue[0] === avoidFirstId) {
    const swapIndex = queue.findIndex((id) => id !== avoidFirstId);
    if (swapIndex > 0) [queue[0], queue[swapIndex]] = [queue[swapIndex], queue[0]];
  }
  return queue;
}

function pickSponsorSplashCampaign(campaigns: AdCampaign[], userKey: string) {
  if (!campaigns.length) return null;
  const candidates = campaigns.filter((item) => canShowSponsorSplash(item, userKey));
  if (!candidates.length) return null;
  const ids = candidates.map((item) => item.id).sort();
  const poolKey = ids.join("|");
  const storageKey = `fulbito:sponsor-splash-rotation:${userKey}`;
  const lastPickedKey = `fulbito:sponsor-splash-last-picked:${userKey}`;
  const lastPickedId = window.sessionStorage.getItem(lastPickedKey);
  let queue: string[] = [];

  try {
    const raw = window.sessionStorage.getItem(storageKey);
    const stored = raw ? JSON.parse(raw) as { poolKey?: string; queue?: string[] } : null;
    if (stored?.poolKey === poolKey && Array.isArray(stored.queue)) {
      const validIds = new Set(ids);
      queue = stored.queue.filter((id) => validIds.has(id));
    }
  } catch {
    queue = [];
  }

  if (!queue.length) queue = shuffleSponsorIds(ids, lastPickedId);
  const pickedId = queue.shift() ?? ids[0];
  const picked = candidates.find((item) => item.id === pickedId) ?? candidates[0] ?? null;
  if (picked) {
    window.sessionStorage.setItem(lastPickedKey, picked.id);
    window.sessionStorage.setItem(storageKey, JSON.stringify({ poolKey, queue }));
  }
  return picked;
}

function createFallbackSponsorSplashCampaign(): AdCampaign {
  const now = new Date().toISOString();
  return {
    id: "fallback-fulbito-splash",
    created_by: null,
    approved_by: null,
    advertiser_name: "Fulbito Arena",
    headline: "Tu liga por fechas entra en modo juego.",
    body: "Fixture, tabla de posiciones, plantel y sponsors con experiencia de torneo real.",
    logo_url: null,
    target_url: fulbitoLiveChannelUrl,
    placement: "sponsor_splash",
    scope: "national",
    latitude: null,
    longitude: null,
    radius_km: 50,
    status: "active",
    starts_at: now,
    ends_at: null,
    sort_order: 999,
    splash_enabled: true,
    splash_cta_label: "Abrir canal",
    splash_close_after_seconds: 5,
    splash_frequency_hours: 12,
    splash_creative_url: "/assets/fubia-2026-ball-brand.webp",
    splash_creative_scale: 1,
    splash_creative_animation: "stadium_bounce",
    splash_sound_variant: "stadium_whistle",
    created_at: now,
    updated_at: now
  };
}

function isSponsorPreviewMode() {
  if (typeof window === "undefined") return false;
  try {
    return new URLSearchParams(window.location.search).get("sponsorPreview") === "1";
  } catch {
    return false;
  }
}

function sponsorPreviewCreativeScaleOverride() {
  if (!isSponsorPreviewMode() || typeof window === "undefined") return null;
  try {
    const value = Number(new URLSearchParams(window.location.search).get("sponsorScale"));
    if (!Number.isFinite(value)) return null;
    return Math.max(0.55, Math.min(1.55, Math.round(value * 100) / 100));
  } catch {
    return null;
  }
}

function sponsorTargetKind(url?: string | null) {
  const value = (url ?? "").toLowerCase();
  if (value.includes("youtube.com") || value.includes("youtu.be")) return "youtube";
  if (value.includes("instagram.com") || value.includes("instagr.am")) return "instagram";
  if (value.includes("facebook.com") || value.includes("fb.com")) return "facebook";
  if (value.includes("tiktok.com")) return "tiktok";
  return "web";
}

function sponsorTargetLabel(kind: ReturnType<typeof sponsorTargetKind>) {
  if (kind === "youtube") return "YouTube";
  if (kind === "instagram") return "Instagram";
  if (kind === "facebook") return "Facebook";
  if (kind === "tiktok") return "TikTok";
  return "Sponsor";
}

function sponsorDefaultCta(url?: string | null) {
  const kind = sponsorTargetKind(url);
  if (kind === "youtube") return "Abrir canal";
  if (kind === "instagram") return "Ver Instagram";
  if (kind === "facebook") return "Ver Facebook";
  if (kind === "tiktok") return "Ver TikTok";
  return "Abrir web";
}

function SponsorTargetIcon({ url }: { url?: string | null }) {
  const kind = sponsorTargetKind(url);
  if (kind === "youtube") return <YouTubeLogo size={18} />;
  if (kind === "instagram") return <span aria-hidden="true" className="sponsor-social-icon sponsor-social-icon--instagram" />;
  if (kind === "facebook") return <span aria-hidden="true" className="sponsor-social-icon sponsor-social-icon--facebook">f</span>;
  if (kind === "tiktok") return <span aria-hidden="true" className="sponsor-social-icon sponsor-social-icon--tiktok">T</span>;
  return <Globe2 aria-hidden="true" size={18} />;
}

function makeNoiseBuffer(audio: AudioContext, durationSeconds: number, decay = true) {
  const sampleRate = audio.sampleRate;
  const frameCount = Math.max(1, Math.floor(sampleRate * durationSeconds));
  const buffer = audio.createBuffer(1, frameCount, sampleRate);
  const data = buffer.getChannelData(0);
  for (let index = 0; index < frameCount; index += 1) {
    const envelope = decay ? 1 - index / frameCount : 1;
    data[index] = (Math.random() * 2 - 1) * envelope;
  }
  return buffer;
}

function connectWithPan(audio: AudioContext, node: AudioNode, destination: AudioNode, pan = 0) {
  if (typeof audio.createStereoPanner === "function") {
    const panner = audio.createStereoPanner();
    panner.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), audio.currentTime);
    node.connect(panner);
    panner.connect(destination);
    return;
  }
  node.connect(destination);
}

function addFilteredNoise(
  audio: AudioContext,
  destination: AudioNode,
  startAt: number,
  duration: number,
  peak: number,
  type: BiquadFilterType,
  frequency: number,
  q = 0.7,
  pan = 0,
  decay = false
) {
  const noise = audio.createBufferSource();
  noise.buffer = makeNoiseBuffer(audio, duration, decay);
  const filter = audio.createBiquadFilter();
  filter.type = type;
  filter.frequency.setValueAtTime(frequency, startAt);
  filter.Q.setValueAtTime(q, startAt);
  const gain = audio.createGain();
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), startAt + 0.035);
  gain.gain.exponentialRampToValueAtTime(0.001, startAt + duration);
  noise.connect(filter);
  filter.connect(gain);
  connectWithPan(audio, gain, destination, pan);
  noise.start(startAt);
  noise.stop(startAt + duration);
}

function addCrowdBurst(
  audio: AudioContext,
  destination: AudioNode,
  startAt: number,
  duration = 1.05,
  peak = 0.045,
  pan = 0,
  frequencyStart = 980,
  frequencyEnd = 1420
) {
  const noise = audio.createBufferSource();
  noise.buffer = makeNoiseBuffer(audio, duration, false);
  const filter = audio.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(frequencyStart, startAt);
  filter.frequency.linearRampToValueAtTime(frequencyEnd, startAt + duration * 0.45);
  filter.Q.setValueAtTime(0.7, startAt);
  const gain = audio.createGain();
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(peak, startAt + 0.08);
  gain.gain.exponentialRampToValueAtTime(0.001, startAt + duration);
  noise.connect(filter);
  filter.connect(gain);
  connectWithPan(audio, gain, destination, pan);
  noise.start(startAt);
  noise.stop(startAt + duration);
}

function addWhistleTone(audio: AudioContext, destination: AudioNode, startAt: number, peak = 0.075, duration = 0.82) {
  const gain = audio.createGain();
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(peak, startAt + 0.025);
  gain.gain.exponentialRampToValueAtTime(0.001, startAt + duration);
  connectWithPan(audio, gain, destination, -0.08);

  const main = audio.createOscillator();
  main.type = "sine";
  main.frequency.setValueAtTime(1880, startAt);
  main.frequency.linearRampToValueAtTime(2440, startAt + duration * 0.2);
  main.frequency.linearRampToValueAtTime(2120, startAt + duration * 0.48);
  main.frequency.linearRampToValueAtTime(2580, startAt + duration * 0.74);
  main.connect(gain);
  main.start(startAt);
  main.stop(startAt + duration);

  const vibrato = audio.createOscillator();
  vibrato.type = "sine";
  vibrato.frequency.setValueAtTime(17, startAt);
  const vibratoDepth = audio.createGain();
  vibratoDepth.gain.setValueAtTime(22, startAt);
  vibrato.connect(vibratoDepth);
  vibratoDepth.connect(main.frequency);
  vibrato.start(startAt);
  vibrato.stop(startAt + duration);

  const overtone = audio.createOscillator();
  overtone.type = "triangle";
  overtone.frequency.setValueAtTime(2780, startAt + 0.02);
  overtone.frequency.linearRampToValueAtTime(3260, startAt + duration * 0.26);
  overtone.frequency.linearRampToValueAtTime(2860, startAt + duration * 0.72);
  overtone.connect(gain);
  overtone.start(startAt + 0.02);
  overtone.stop(startAt + Math.max(0.28, duration * 0.86));

  addFilteredNoise(audio, destination, startAt + 0.01, Math.min(0.48, duration * 0.72), peak * 0.28, "highpass", 2700, 0.45, 0.08, true);
}

function addKick(audio: AudioContext, destination: AudioNode, startAt: number) {
  const gain = audio.createGain();
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(0.06, startAt + 0.014);
  gain.gain.exponentialRampToValueAtTime(0.001, startAt + 0.28);
  gain.connect(destination);
  const kick = audio.createOscillator();
  kick.type = "sine";
  kick.frequency.setValueAtTime(138, startAt);
  kick.frequency.exponentialRampToValueAtTime(52, startAt + 0.24);
  kick.connect(gain);
  kick.start(startAt);
  kick.stop(startAt + 0.3);
  addFilteredNoise(audio, destination, startAt + 0.002, 0.09, 0.018, "highpass", 1150, 0.42, 0, true);
}

function addStadiumHorn(audio: AudioContext, destination: AudioNode, startAt: number, duration = 0.9, peak = 0.06) {
  const gain = audio.createGain();
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(peak, startAt + 0.05);
  gain.gain.exponentialRampToValueAtTime(0.001, startAt + duration);
  connectWithPan(audio, gain, destination, -0.12);

  const horn = audio.createOscillator();
  horn.type = "sawtooth";
  horn.frequency.setValueAtTime(172, startAt);
  horn.frequency.linearRampToValueAtTime(196, startAt + duration * 0.26);
  horn.frequency.linearRampToValueAtTime(146, startAt + duration * 0.78);
  horn.connect(gain);
  horn.start(startAt);
  horn.stop(startAt + duration);

  const body = audio.createOscillator();
  body.type = "sine";
  body.frequency.setValueAtTime(86, startAt);
  body.frequency.linearRampToValueAtTime(74, startAt + duration);
  body.connect(gain);
  body.start(startAt);
  body.stop(startAt + duration);
}

function addBrightRiser(audio: AudioContext, destination: AudioNode, startAt: number, duration = 0.72, peak = 0.026) {
  const gain = audio.createGain();
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(peak, startAt + duration * 0.42);
  gain.gain.exponentialRampToValueAtTime(0.001, startAt + duration);
  connectWithPan(audio, gain, destination, 0.18);

  const riser = audio.createOscillator();
  riser.type = "triangle";
  riser.frequency.setValueAtTime(520, startAt);
  riser.frequency.exponentialRampToValueAtTime(1680, startAt + duration);
  riser.connect(gain);
  riser.start(startAt);
  riser.stop(startAt + duration);
  addFilteredNoise(audio, destination, startAt, duration, peak * 0.38, "highpass", 2200, 0.55, -0.18, true);
}

function addPulseHits(audio: AudioContext, destination: AudioNode, startAt: number, count = 3, spacing = 0.16) {
  for (let index = 0; index < count; index += 1) {
    const offset = startAt + index * spacing;
    addKick(audio, destination, offset);
    addFilteredNoise(audio, destination, offset + 0.01, 0.08, 0.012, "bandpass", 1850 + index * 260, 0.9, index % 2 ? 0.36 : -0.36, true);
  }
}

let browserAudioUnlocked = false;

function unlockBrowserAudio() {
  browserAudioUnlocked = true;
}

if (typeof window !== "undefined") {
  window.addEventListener("pointerdown", unlockBrowserAudio, { once: true, passive: true });
  window.addEventListener("keydown", unlockBrowserAudio, { once: true });
}

function playSponsorSound(variant: AdCampaign["splash_sound_variant"] = "stadium_whistle") {
  const soundVariant = isSponsorSoundVariant(variant) ? variant : "stadium_whistle";
  if (soundVariant === "off") return;
  if (!browserAudioUnlocked) return;
  try {
    const AudioContextClass = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;
    const audio = new AudioContextClass();
    const now = audio.currentTime + 0.02;
    const master = audio.createGain();
    master.gain.setValueAtTime(0.0001, now);
    master.gain.exponentialRampToValueAtTime(0.86, now + 0.025);
    master.gain.exponentialRampToValueAtTime(0.001, now + 2.65);

    const compressor = audio.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-18, now);
    compressor.knee.setValueAtTime(18, now);
    compressor.ratio.setValueAtTime(5, now);
    compressor.attack.setValueAtTime(0.006, now);
    compressor.release.setValueAtTime(0.18, now);

    const dry = audio.createGain();
    dry.gain.setValueAtTime(0.82, now);
    const delay = audio.createDelay(0.65);
    delay.delayTime.setValueAtTime(0.115, now);
    const wet = audio.createGain();
    wet.gain.setValueAtTime(0.13, now);
    const feedback = audio.createGain();
    feedback.gain.setValueAtTime(0.18, now);

    master.connect(compressor);
    compressor.connect(dry);
    dry.connect(audio.destination);
    compressor.connect(delay);
    delay.connect(wet);
    wet.connect(audio.destination);
    delay.connect(feedback);
    feedback.connect(delay);
    void audio.resume?.();

    if (soundVariant === "crowd_goal") {
      addKick(audio, master, now);
      addCrowdBurst(audio, master, now + 0.04, 1.75, 0.082, -0.55, 720, 1180);
      addCrowdBurst(audio, master, now + 0.11, 1.9, 0.074, 0.48, 1040, 1620);
      addCrowdBurst(audio, master, now + 0.2, 1.55, 0.052, 0.04, 1560, 2200);
      addFilteredNoise(audio, master, now + 0.16, 0.42, 0.02, "highpass", 2600, 0.5, 0.2, true);
    } else if (soundVariant === "double_whistle") {
      addWhistleTone(audio, master, now, 0.07, 0.42);
      addWhistleTone(audio, master, now + 0.29, 0.055, 0.46);
      addFilteredNoise(audio, master, now + 0.1, 0.55, 0.012, "highpass", 2800, 0.45, 0.2, true);
    } else if (soundVariant === "kickoff_hype") {
      addPulseHits(audio, master, now, 3, 0.18);
      addBrightRiser(audio, master, now + 0.06, 0.82, 0.03);
      addCrowdBurst(audio, master, now + 0.22, 1.35, 0.052, -0.42, 860, 1420);
      addCrowdBurst(audio, master, now + 0.36, 1.32, 0.044, 0.44, 1240, 1880);
    } else if (soundVariant === "final_whistle") {
      addWhistleTone(audio, master, now, 0.072, 0.78);
      addWhistleTone(audio, master, now + 0.52, 0.05, 0.58);
      addKick(audio, master, now + 0.14);
      addCrowdBurst(audio, master, now + 0.38, 1.78, 0.07, -0.52, 760, 1320);
      addCrowdBurst(audio, master, now + 0.52, 1.85, 0.064, 0.5, 1120, 1760);
    } else if (soundVariant === "stadium_horn") {
      addStadiumHorn(audio, master, now, 0.92, 0.058);
      addStadiumHorn(audio, master, now + 0.58, 0.72, 0.038);
      addCrowdBurst(audio, master, now + 0.18, 1.45, 0.044, 0.38, 760, 1320);
    } else if (soundVariant === "penalty_alert") {
      addWhistleTone(audio, master, now, 0.076, 0.5);
      addPulseHits(audio, master, now + 0.28, 2, 0.12);
      addFilteredNoise(audio, master, now + 0.08, 0.64, 0.024, "highpass", 3400, 0.72, 0.05, true);
      addCrowdBurst(audio, master, now + 0.42, 0.95, 0.034, -0.36, 980, 1520);
    } else {
      addWhistleTone(audio, master, now, soundVariant === "classic_whistle" ? 0.074 : 0.066, soundVariant === "classic_whistle" ? 0.78 : 0.7);
      if (soundVariant === "stadium_whistle") {
        addKick(audio, master, now + 0.04);
        addWhistleTone(audio, master, now + 0.34, 0.034, 0.36);
        addCrowdBurst(audio, master, now + 0.1, 1.35, 0.044, -0.5, 780, 1320);
        addCrowdBurst(audio, master, now + 0.24, 1.42, 0.038, 0.52, 1240, 1720);
        addFilteredNoise(audio, master, now + 0.42, 0.32, 0.014, "highpass", 3100, 0.55, 0.14, true);
      }
    }

    window.setTimeout(() => void audio.close(), 3200);
  } catch {
    // Browser audio permissions may block automatic sponsor sounds before user interaction.
  }
}

function sponsorCreativeScale(campaign: AdCampaign) {
  const value = sponsorPreviewCreativeScaleOverride() ?? Number(campaign.splash_creative_scale ?? 1);
  if (!Number.isFinite(value)) return 1;
  return Math.max(0.55, Math.min(1.55, Math.round(value * 100) / 100));
}

function sponsorCreativeAnimation(campaign: AdCampaign) {
  const value = campaign.splash_creative_animation ?? "stadium_bounce";
  if (["none", "soft_zoom", "stadium_bounce", "pulse_glow", "slide_pan"].includes(value)) return value;
  return "stadium_bounce";
}

type SponsorSplashScene =
  | "yellow_card"
  | "yellow_match"
  | "official_ball"
  | "official_cup"
  | "official_cup_silver"
  | "official_medal"
  | "official_medal_silver"
  | "match_ready"
  | "fulbito_tv_fans"
  | "yellow_card_premium";

const sponsorSplashScenes: SponsorSplashScene[] = [
  "yellow_card",
  "yellow_match",
  "official_ball",
  "official_cup",
  "official_cup_silver",
  "official_medal",
  "official_medal_silver",
  "yellow_card_premium"
];

function isSponsorSplashScene(value: string | null): value is SponsorSplashScene {
  return sponsorSplashScenes.includes(value as SponsorSplashScene);
}

function isOfficialCupScene(scene: SponsorSplashScene) {
  return scene === "official_cup" || scene === "official_cup_silver";
}

function isOfficialMedalScene(scene: SponsorSplashScene) {
  return scene === "official_medal" || scene === "official_medal_silver";
}

function isOfficialAwardScene(scene: SponsorSplashScene) {
  return isOfficialCupScene(scene) || isOfficialMedalScene(scene);
}

function isSilverAwardScene(scene: SponsorSplashScene) {
  return scene === "official_cup_silver" || scene === "official_medal_silver";
}

function isYellowSponsorScene(scene: SponsorSplashScene) {
  return scene === "yellow_card" || scene === "yellow_match" || scene === "yellow_card_premium";
}

function pickSponsorSplashScene(): SponsorSplashScene {
  const fallback = "yellow_card";
  if (typeof window === "undefined") return fallback;
  try {
    const requestedScene = new URLSearchParams(window.location.search).get("sponsorScene");
    if (isSponsorSplashScene(requestedScene)) {
      window.localStorage.setItem("fulbito:sponsor-splash-last-scene", requestedScene);
      return requestedScene;
    }
    const storageKey = "fulbito:sponsor-splash-last-scene";
    const lastScene = window.localStorage.getItem(storageKey) as SponsorSplashScene | null;
    const lastIndex = isSponsorSplashScene(lastScene) ? sponsorSplashScenes.indexOf(lastScene) : -1;
    const nextScene = sponsorSplashScenes[(lastIndex + 1) % sponsorSplashScenes.length] ?? fallback;
    window.localStorage.setItem(storageKey, nextScene);
    return nextScene;
  } catch {
    return sponsorSplashScenes[0] ?? fallback;
  }
}

function sponsorSplashSceneLabel(scene: SponsorSplashScene) {
  if (scene === "yellow_match") return "Tarjeta en cancha";
  if (scene === "official_ball") return "Balon auspiciado";
  if (scene === "official_cup") return "Copa oficial Fulbito";
  if (scene === "official_cup_silver") return "Copa plata Fulbito";
  if (scene === "official_medal") return "Medalla numero uno";
  if (scene === "official_medal_silver") return "Medalla plata";
  if (scene === "match_ready") return "Todo listo para jugar";
  if (scene === "fulbito_tv_fans") return "Fulbito TV en vivo";
  if (scene === "yellow_card_premium") return "Presenta esta jugada";
  return "Tarjeta del arbitro";
}

function sponsorSplashSceneImage(scene: SponsorSplashScene) {
  if (scene === "yellow_match") return "/assets/arena-stadium-bg-v2.webp";
  if (scene === "official_ball") return "/assets/sponsor-scene-official-ball.webp";
  if (isOfficialCupScene(scene)) return "/assets/sponsor-scene-official-cup.webp";
  if (isOfficialMedalScene(scene)) return "/assets/sponsor-scene-official-cup.webp";
  if (scene === "match_ready") return "/assets/sponsor-scene-match-ready.webp";
  if (scene === "fulbito_tv_fans") return "/assets/sponsor-scene-fulbito-tv-fans.webp";
  if (scene === "yellow_card_premium") return "/assets/arena-stadium-bg-v2.webp";
  return "/assets/sponsor-yellow-card-hand.webp";
}

export function SponsorShowpiece3D({ logoUrl, advertiserName, sceneType }: { logoUrl?: string | null; advertiserName: string; sceneType: SponsorSplashScene }) {
  const mountRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    let cleanup = () => {};

    async function mountShowpiece() {
      const mount = mountRef.current;
      if (!mount) return;
      const THREE = await loadThreeModule();
      if (cancelled || !mountRef.current) return;

      const scene = new THREE.Scene();
      const cupScene = isOfficialCupScene(sceneType);
      const medalScene = isOfficialMedalScene(sceneType);
      const awardScene = isOfficialAwardScene(sceneType);
      const silverAward = isSilverAwardScene(sceneType);
      const yellowScene = isYellowSponsorScene(sceneType);
      const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
      camera.position.set(0, 0, awardScene ? 4.8 : 4.1);

      const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "high-performance" });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.65));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = awardScene ? 1.12 : 1.04;
      mount.appendChild(renderer.domElement);

      const textureCanvas = document.createElement("canvas");
      textureCanvas.width = 1024;
      textureCanvas.height = 512;
      const texture = new THREE.CanvasTexture(textureCanvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.wrapS = THREE.RepeatWrapping;
      texture.wrapT = THREE.ClampToEdgeWrapping;
      texture.anisotropy = 4;
      const bumpCanvas = document.createElement("canvas");
      bumpCanvas.width = 1024;
      bumpCanvas.height = 512;
      const bumpTexture = new THREE.CanvasTexture(bumpCanvas);
      bumpTexture.wrapS = THREE.RepeatWrapping;
      bumpTexture.wrapT = THREE.ClampToEdgeWrapping;
      bumpTexture.anisotropy = 4;
      const sponsorTextureCanvas = document.createElement("canvas");
      sponsorTextureCanvas.width = 512;
      sponsorTextureCanvas.height = 512;
      const sponsorTexture = new THREE.CanvasTexture(sponsorTextureCanvas);
      sponsorTexture.colorSpace = THREE.SRGBColorSpace;
      const trophyLogoTextureCanvas = document.createElement("canvas");
      trophyLogoTextureCanvas.width = 512;
      trophyLogoTextureCanvas.height = 512;
      const trophyLogoTexture = new THREE.CanvasTexture(trophyLogoTextureCanvas);
      trophyLogoTexture.colorSpace = THREE.SRGBColorSpace;
      const liveScreenTextureCanvas = document.createElement("canvas");
      liveScreenTextureCanvas.width = 1024;
      liveScreenTextureCanvas.height = 576;
      const liveScreenTexture = new THREE.CanvasTexture(liveScreenTextureCanvas);
      liveScreenTexture.colorSpace = THREE.SRGBColorSpace;
      let yellowHandTexture: import("three").Texture | null = null;
      if (yellowScene) {
        try {
          yellowHandTexture = await new THREE.TextureLoader().loadAsync("/assets/sponsor-yellow-card-hand.webp");
          yellowHandTexture.colorSpace = THREE.SRGBColorSpace;
          yellowHandTexture.anisotropy = 4;
          yellowHandTexture.needsUpdate = true;
        } catch {
          yellowHandTexture = null;
        }
        if (cancelled || !mountRef.current) {
          yellowHandTexture?.dispose();
          return;
        }
      }

      type BallBrandingSlot = {
        x: number;
        y: number;
        width: number;
        height: number;
        rotation: number;
        prominence: "primary" | "secondary" | "accent";
      };

      const ballBrandingConfig = {
        name: "modern-premium",
        base: "#f7f4e8",
        seam: "#17212b",
        shadow: "#cfd8dc",
        colors: ["#f23142", "#1268ff", "#11b875", "#f5ca48"],
        brandingLayout: "balanced-five-panel",
        brandingSlots: [
          { x: 514, y: 256, width: 218, height: 132, rotation: -3, prominence: "primary" },
          { x: 248, y: 178, width: 150, height: 92, rotation: -18, prominence: "secondary" },
          { x: 776, y: 344, width: 150, height: 92, rotation: 18, prominence: "secondary" },
          { x: 120, y: 356, width: 154, height: 88, rotation: 16, prominence: "accent" },
          { x: 908, y: 150, width: 154, height: 88, rotation: -15, prominence: "accent" }
        ] satisfies BallBrandingSlot[]
      };

      const drawTexture = (logo?: HTMLImageElement) => {
        const ctx = textureCanvas.getContext("2d");
        if (!ctx) return;
        const bumpCtx = bumpCanvas.getContext("2d");
        if (!bumpCtx) return;
        const width = textureCanvas.width;
        const height = textureCanvas.height;

        ctx.clearRect(0, 0, width, height);
        bumpCtx.clearRect(0, 0, width, height);

        const baseGradient = ctx.createLinearGradient(0, 0, width, height);
        baseGradient.addColorStop(0, "#ffffff");
        baseGradient.addColorStop(0.22, ballBrandingConfig.base);
        baseGradient.addColorStop(0.5, "#eef4f2");
        baseGradient.addColorStop(0.76, "#fff8de");
        baseGradient.addColorStop(1, "#e8edf0");
        ctx.fillStyle = baseGradient;
        ctx.fillRect(0, 0, width, height);
        bumpCtx.fillStyle = "#787878";
        bumpCtx.fillRect(0, 0, width, height);

        // Microtextura: ruido liviano sobre canvas, barato y editable, para evitar aspecto plastico plano.
        const grain = ctx.createImageData(width, height);
        for (let i = 0; i < grain.data.length; i += 4) {
          const shade = 225 + Math.floor(Math.random() * 24);
          grain.data[i] = shade;
          grain.data[i + 1] = shade;
          grain.data[i + 2] = shade;
          grain.data[i + 3] = 18;
        }
        ctx.putImageData(grain, 0, 0);
        ctx.globalCompositeOperation = "multiply";
        ctx.globalAlpha = 0.08;
        ctx.fillStyle = "#eef3f0";
        ctx.fillRect(0, 0, width, height);
        ctx.globalCompositeOperation = "source-over";
        ctx.globalAlpha = 1;

        const drawSeam = (points: Array<[number, number]>, widthPx = 12) => {
          ctx.save();
          bumpCtx.save();
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          ctx.strokeStyle = "rgba(9, 22, 31, .16)";
          ctx.lineWidth = widthPx + 9;
          bumpCtx.strokeStyle = "#4e4e4e";
          bumpCtx.lineWidth = widthPx + 10;
          bumpCtx.lineCap = "round";
          bumpCtx.lineJoin = "round";
          ctx.beginPath();
          bumpCtx.beginPath();
          points.forEach(([x, y], index) => {
            if (index === 0) {
              ctx.moveTo(x, y);
              bumpCtx.moveTo(x, y);
            } else {
              const [px, py] = points[index - 1];
              ctx.quadraticCurveTo(px, py, (px + x) / 2, (py + y) / 2);
              bumpCtx.quadraticCurveTo(px, py, (px + x) / 2, (py + y) / 2);
            }
          });
          ctx.stroke();
          bumpCtx.stroke();
          ctx.strokeStyle = "rgba(255, 255, 255, .6)";
          ctx.lineWidth = Math.max(2, widthPx * 0.22);
          ctx.stroke();
          bumpCtx.strokeStyle = "#9b9b9b";
          bumpCtx.lineWidth = Math.max(2, widthPx * 0.22);
          bumpCtx.stroke();
          ctx.restore();
          bumpCtx.restore();
        };

        const drawRibbon = (x: number, y: number, color: string, flip = 1, scale = 1) => {
          ctx.save();
          ctx.translate(x, y);
          ctx.scale(flip * scale, scale);
          const ribbon = ctx.createLinearGradient(-140, -70, 150, 78);
          ribbon.addColorStop(0, color);
          ribbon.addColorStop(0.58, `${color}dd`);
          ribbon.addColorStop(1, "rgba(255,255,255,.28)");
          ctx.fillStyle = ribbon;
          ctx.beginPath();
          ctx.moveTo(-168, -56);
          ctx.bezierCurveTo(-94, -96, 12, -60, 84, -18);
          ctx.bezierCurveTo(154, 23, 172, 78, 116, 96);
          ctx.bezierCurveTo(36, 124, -54, 84, -128, 44);
          ctx.bezierCurveTo(-190, 10, -212, -28, -168, -56);
          ctx.fill();
          ctx.strokeStyle = "rgba(255,255,255,.32)";
          ctx.lineWidth = 5;
          ctx.stroke();
          ctx.restore();
        };

        drawRibbon(206, 128, ballBrandingConfig.colors[0]);
        drawRibbon(810, 136, ballBrandingConfig.colors[1], -1);
        drawRibbon(300, 388, ballBrandingConfig.colors[2], -1);
        drawRibbon(720, 392, ballBrandingConfig.colors[3]);

        const seamPaths: Array<Array<[number, number]>> = [
          [[-40, 64], [138, 88], [286, 154], [438, 228], [612, 280], [820, 286], [1088, 240]],
          [[-28, 348], [154, 298], [318, 278], [502, 292], [688, 360], [874, 426], [1088, 448]],
          [[148, -24], [206, 100], [196, 236], [142, 356], [126, 536]],
          [[882, -24], [810, 100], [826, 236], [894, 358], [908, 536]],
          [[388, -26], [456, 72], [500, 184], [512, 302], [552, 536]],
          [[642, -26], [580, 80], [550, 196], [528, 312], [474, 536]]
        ];
        seamPaths.forEach((path, index) => drawSeam(path, index < 2 ? 13 : 10));

        const drawBrandingPanel = (panel: BallBrandingSlot) => {
          ctx.save();
          bumpCtx.save();
          ctx.translate(panel.x, panel.y);
          bumpCtx.translate(panel.x, panel.y);
          ctx.rotate((panel.rotation * Math.PI) / 180);
          bumpCtx.rotate((panel.rotation * Math.PI) / 180);

          const rx = -panel.width / 2;
          const ry = -panel.height / 2;
          const radius = panel.prominence === "primary" ? 34 : 24;
          const isPrimary = panel.prominence === "primary";
          ctx.beginPath();
          ctx.roundRect(rx, ry, panel.width, panel.height, radius);
          ctx.fillStyle = isPrimary ? "rgba(255, 255, 255, .94)" : panel.prominence === "accent" ? "rgba(255, 255, 255, .78)" : "rgba(255, 255, 255, .86)";
          ctx.fill();
          ctx.lineWidth = isPrimary ? 8 : 6;
          ctx.strokeStyle = isPrimary ? "rgba(255, 211, 75, .78)" : panel.prominence === "accent" ? "rgba(255, 228, 124, .54)" : "rgba(12, 206, 221, .52)";
          ctx.stroke();

          bumpCtx.beginPath();
          bumpCtx.roundRect(rx, ry, panel.width, panel.height, radius);
          bumpCtx.fillStyle = isPrimary ? "#bdbdbd" : "#b4b4b4";
          bumpCtx.fill();
          bumpCtx.lineWidth = isPrimary ? 7 : 5;
          bumpCtx.strokeStyle = "#6b6b6b";
          bumpCtx.stroke();

          ctx.clip();
          ctx.globalAlpha = isPrimary ? 0.4 : 0.3;
          ctx.fillStyle = "#f9fff8";
          ctx.fillRect(rx, ry, panel.width * 0.46, panel.height);
          ctx.globalAlpha = 1;
          if (logo) {
            const logoSize = isPrimary ? Math.min(panel.width * 0.72, panel.height * 0.74) : Math.min(panel.width * 0.72, panel.height * 0.76);
            const logoY = 0;
            ctx.shadowColor = "rgba(0, 0, 0, .22)";
            ctx.shadowBlur = 8;
            ctx.drawImage(logo, -logoSize / 2, logoY - logoSize / 2, logoSize, logoSize);
          } else {
            ctx.fillStyle = "#07131c";
            ctx.font = `900 ${Math.max(18, panel.height * 0.2)}px system-ui, sans-serif`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText("SPONSOR", 0, 0, panel.width - 26);
          }
          ctx.shadowBlur = 0;
          ctx.restore();
          bumpCtx.restore();
        };
        // Los slots viven en el canvas UV: se proyectan con la textura sobre la esfera y respetan la rotacion 360 sin decals flotantes.
        ballBrandingConfig.brandingSlots.forEach(drawBrandingPanel);

        ctx.globalAlpha = 0.26;
        ctx.strokeStyle = "rgba(255,255,255,.72)";
        ctx.lineWidth = 3;
        for (let y = 44; y < height; y += 72) {
          ctx.beginPath();
          ctx.moveTo(-20, y);
          ctx.bezierCurveTo(240, y - 28, 650, y + 34, width + 20, y - 16);
          ctx.stroke();
        }

        ctx.globalAlpha = 1;
        texture.needsUpdate = true;
        bumpTexture.needsUpdate = true;

        const sponsorCtx = sponsorTextureCanvas.getContext("2d");
        if (!sponsorCtx) return;
        sponsorCtx.clearRect(0, 0, sponsorTextureCanvas.width, sponsorTextureCanvas.height);
        const sponsorGradient = sponsorCtx.createRadialGradient(190, 150, 18, 256, 256, 280);
        sponsorGradient.addColorStop(0, "rgba(255,255,255,.98)");
        sponsorGradient.addColorStop(0.5, "rgba(245,248,240,.96)");
        sponsorGradient.addColorStop(1, "rgba(210,178,94,.92)");
        sponsorCtx.fillStyle = sponsorGradient;
        sponsorCtx.fillRect(0, 0, 512, 512);
        sponsorCtx.strokeStyle = "rgba(16, 28, 34, .5)";
        sponsorCtx.lineWidth = 10;
        sponsorCtx.strokeRect(22, 22, 468, 468);
        sponsorCtx.fillStyle = "rgba(255,255,255,.78)";
        sponsorCtx.beginPath();
        sponsorCtx.roundRect(62, 62, 388, 388, 58);
        sponsorCtx.fill();
        sponsorCtx.strokeStyle = "rgba(255, 220, 108, .58)";
        sponsorCtx.lineWidth = 8;
        sponsorCtx.stroke();
        sponsorCtx.fillStyle = "rgba(255,255,255,.38)";
        sponsorCtx.beginPath();
        sponsorCtx.roundRect(72, 72, 155, 368, 48);
        sponsorCtx.fill();
        if (logo) {
          sponsorCtx.shadowColor = "rgba(0,0,0,.22)";
          sponsorCtx.shadowBlur = 18;
          sponsorCtx.drawImage(logo, 116, 116, 280, 280);
          sponsorCtx.shadowBlur = 0;
        } else {
          sponsorCtx.fillStyle = "#07131c";
          sponsorCtx.font = "900 46px system-ui, sans-serif";
          sponsorCtx.textAlign = "center";
          sponsorCtx.textBaseline = "middle";
          sponsorCtx.fillText("SPONSOR", 256, 256);
        }
        sponsorTexture.needsUpdate = true;

        const trophyLogoCtx = trophyLogoTextureCanvas.getContext("2d");
        if (!trophyLogoCtx) return;
        trophyLogoCtx.clearRect(0, 0, trophyLogoTextureCanvas.width, trophyLogoTextureCanvas.height);
        trophyLogoCtx.save();
        trophyLogoCtx.translate(256, 256);
        const glow = trophyLogoCtx.createRadialGradient(0, 0, 20, 0, 0, 230);
        glow.addColorStop(0, "rgba(255, 242, 184, .42)");
        glow.addColorStop(0.58, "rgba(255, 214, 88, .16)");
        glow.addColorStop(1, "rgba(255, 214, 88, 0)");
        trophyLogoCtx.fillStyle = glow;
        trophyLogoCtx.beginPath();
        trophyLogoCtx.ellipse(0, 0, 238, 188, 0, 0, Math.PI * 2);
        trophyLogoCtx.fill();
        if (logo) {
          const maxWidth = 390;
          const maxHeight = 390;
          const imageRatio = logo.naturalWidth && logo.naturalHeight ? logo.naturalWidth / logo.naturalHeight : 1;
          const boxRatio = maxWidth / maxHeight;
          const drawWidth = imageRatio > boxRatio ? maxWidth : maxHeight * imageRatio;
          const drawHeight = imageRatio > boxRatio ? maxWidth / imageRatio : maxHeight;
          const scratch = document.createElement("canvas");
          scratch.width = Math.max(1, Math.round(drawWidth));
          scratch.height = Math.max(1, Math.round(drawHeight));
          const scratchCtx = scratch.getContext("2d");
          if (scratchCtx) {
            scratchCtx.drawImage(logo, 0, 0, scratch.width, scratch.height);
            const imageData = scratchCtx.getImageData(0, 0, scratch.width, scratch.height);
            for (let index = 0; index < imageData.data.length; index += 4) {
              const red = imageData.data[index];
              const green = imageData.data[index + 1];
              const blue = imageData.data[index + 2];
              const max = Math.max(red, green, blue);
              const min = Math.min(red, green, blue);
              if (max > 232 && max - min < 22) {
                imageData.data[index + 3] = Math.max(0, imageData.data[index + 3] - 236);
              }
            }
            scratchCtx.putImageData(imageData, 0, 0);
            trophyLogoCtx.shadowColor = "rgba(0, 0, 0, .42)";
            trophyLogoCtx.shadowBlur = 18;
            trophyLogoCtx.drawImage(scratch, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
            trophyLogoCtx.shadowBlur = 0;
          }
        } else {
          trophyLogoCtx.fillStyle = "#fff4c7";
          trophyLogoCtx.font = "900 52px system-ui, sans-serif";
          trophyLogoCtx.textAlign = "center";
          trophyLogoCtx.textBaseline = "middle";
          trophyLogoCtx.fillText("SPONSOR", 0, 0);
        }
        trophyLogoCtx.restore();
        trophyLogoTexture.needsUpdate = true;

        const screenCtx = liveScreenTextureCanvas.getContext("2d");
        if (!screenCtx) return;
        screenCtx.clearRect(0, 0, liveScreenTextureCanvas.width, liveScreenTextureCanvas.height);
        const screenGradient = screenCtx.createLinearGradient(0, 0, 1024, 576);
        screenGradient.addColorStop(0, "#06121b");
        screenGradient.addColorStop(0.36, "#08333a");
        screenGradient.addColorStop(0.7, "#102018");
        screenGradient.addColorStop(1, "#02070b");
        screenCtx.fillStyle = screenGradient;
        screenCtx.fillRect(0, 0, 1024, 576);
        screenCtx.globalAlpha = 0.24;
        screenCtx.fillStyle = "#1eeef4";
        for (let x = -80; x < 1100; x += 92) {
          screenCtx.fillRect(x, 0, 16, 576);
        }
        screenCtx.globalAlpha = 1;
        screenCtx.fillStyle = "rgba(255, 220, 96, .95)";
        screenCtx.font = "900 46px system-ui, sans-serif";
        screenCtx.textAlign = "left";
        screenCtx.fillText("FULBITO LIVE", 54, 82);
        screenCtx.fillStyle = "#ffffff";
        screenCtx.font = "900 58px system-ui, sans-serif";
        screenCtx.fillText("PUBLICIDAD", 54, 146);
        screenCtx.fillStyle = "rgba(255,255,255,.72)";
        screenCtx.font = "700 28px system-ui, sans-serif";
        screenCtx.fillText("Reacciones en vivo", 54, 190);
        screenCtx.save();
        screenCtx.translate(512, 286);
        screenCtx.fillStyle = "rgba(2, 8, 12, .72)";
        screenCtx.beginPath();
        screenCtx.roundRect(-176, -132, 352, 264, 46);
        screenCtx.fill();
        screenCtx.strokeStyle = "rgba(255, 221, 103, .9)";
        screenCtx.lineWidth = 8;
        screenCtx.stroke();
        if (logo) {
          screenCtx.drawImage(logo, -106, -106, 212, 212);
        } else {
          screenCtx.fillStyle = "#f7d45c";
          screenCtx.font = "900 38px system-ui, sans-serif";
          screenCtx.textAlign = "center";
          screenCtx.textBaseline = "middle";
          screenCtx.fillText("SPONSOR", 0, 0);
        }
        screenCtx.restore();
        const drawHeart = (x: number, y: number, scale: number, color: string) => {
          screenCtx.save();
          screenCtx.translate(x, y);
          screenCtx.scale(scale, scale);
          screenCtx.fillStyle = color;
          screenCtx.beginPath();
          screenCtx.moveTo(0, 24);
          screenCtx.bezierCurveTo(-62, -20, -34, -72, 0, -38);
          screenCtx.bezierCurveTo(34, -72, 62, -20, 0, 24);
          screenCtx.fill();
          screenCtx.restore();
        };
        drawHeart(850, 106, 0.62, "#ff315a");
        drawHeart(908, 192, 0.42, "#ff6c8d");
        drawHeart(812, 256, 0.34, "#ff315a");
        drawHeart(914, 346, 0.52, "#ffbd45");
        drawHeart(812, 430, 0.38, "#27e6ee");
        screenCtx.fillStyle = "rgba(255,255,255,.88)";
        screenCtx.font = "900 34px system-ui, sans-serif";
        screenCtx.textAlign = "right";
        screenCtx.fillText("1.2K", 960, 86);
        liveScreenTexture.needsUpdate = true;
      };

      drawTexture();
      if (logoUrl) {
        const image = new Image();
        image.crossOrigin = "anonymous";
        image.decoding = "async";
        image.onload = () => drawTexture(image);
        image.onerror = () => drawTexture();
        image.src = logoUrl;
      }

      const ballMaterial = new THREE.MeshPhysicalMaterial({
        map: texture,
        bumpMap: bumpTexture,
        bumpScale: 0.045,
        roughness: 0.34,
        metalness: 0.04,
        clearcoat: 0.78,
        clearcoatRoughness: 0.24
      });
      const goldMaterial = new THREE.MeshPhysicalMaterial({
        color: 0xe9b83f,
        roughness: 0.28,
        metalness: 0.76,
        clearcoat: 0.45,
        clearcoatRoughness: 0.18
      });
      const trophyMaterial = new THREE.MeshPhysicalMaterial({
        color: silverAward ? 0xf6fbff : 0xffd979,
        roughness: silverAward ? 0.18 : 0.2,
        metalness: silverAward ? 0.68 : 0.62,
        clearcoat: silverAward ? 0.9 : 0.82,
        clearcoatRoughness: silverAward ? 0.08 : 0.1,
        reflectivity: silverAward ? 0.86 : 0.78,
        emissive: silverAward ? 0x07121a : 0x2a1700,
        emissiveIntensity: silverAward ? 0.08 : 0.1
      });
      const trophyShadowMaterial = new THREE.MeshPhysicalMaterial({
        color: silverAward ? 0x8f9ba7 : 0x8b6420,
        roughness: silverAward ? 0.18 : 0.2,
        metalness: silverAward ? 0.92 : 0.88,
        clearcoat: 0.6,
        clearcoatRoughness: 0.12
      });
      const darkMaterial = new THREE.MeshPhysicalMaterial({
        color: 0x07131c,
        roughness: 0.5,
        metalness: 0.34,
        clearcoat: 0.35
      });
      const sponsorMaterial = new THREE.MeshPhysicalMaterial({
        map: sponsorTexture,
        roughness: 0.38,
        metalness: 0.08,
        clearcoat: 0.6,
        transparent: true,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
        depthWrite: false
      });
      const trophyLogoMaterial = new THREE.MeshPhysicalMaterial({
        map: trophyLogoTexture,
        roughness: 0.3,
        metalness: 0.05,
        clearcoat: 0.54,
        transparent: true,
        alphaTest: 0.035,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -5,
        polygonOffsetUnits: -5,
        depthWrite: false
      });
      const liveScreenMaterial = new THREE.MeshPhysicalMaterial({
        map: liveScreenTexture,
        roughness: 0.2,
        metalness: 0.04,
        clearcoat: 0.9,
        emissive: 0x0a2e34,
        emissiveIntensity: 0.5
      });
      const skinMaterial = new THREE.MeshPhysicalMaterial({
        color: 0xc78355,
        roughness: 0.54,
        metalness: 0.02,
        clearcoat: 0.18
      });
      const yellowCardMaterial = new THREE.MeshPhysicalMaterial({
        color: 0xffd447,
        roughness: 0.16,
        metalness: 0.05,
        clearcoat: 0.96,
        clearcoatRoughness: 0.08,
        reflectivity: 0.82
      });
      const yellowCardBackMaterial = new THREE.MeshPhysicalMaterial({
        color: 0xb87516,
        roughness: 0.24,
        metalness: 0.1,
        clearcoat: 0.62,
        clearcoatRoughness: 0.13
      });
      const whitePlateMaterial = new THREE.MeshPhysicalMaterial({
        color: 0xf8f7ec,
        roughness: 0.2,
        metalness: 0.03,
        clearcoat: 0.86,
        clearcoatRoughness: 0.1
      });
      const glintMaterial = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.18,
        depthWrite: false
      });
      const yellowHandMaterial = yellowHandTexture ? new THREE.MeshPhysicalMaterial({
        map: yellowHandTexture,
        transparent: true,
        alphaTest: 0.06,
        side: THREE.DoubleSide,
        roughness: 0.42,
        metalness: 0.02,
        clearcoat: 0.28,
        clearcoatRoughness: 0.28,
        depthTest: true,
        depthWrite: false
      }) : null;

      const root = new THREE.Group();
      scene.add(root);
      const disposableGeometries: Array<{ dispose: () => void }> = [];
      const addGeometry = <T extends { dispose: () => void }>(geometry: T) => {
        disposableGeometries.push(geometry);
        return geometry;
      };
      const disposableMaterials: Array<{ dispose: () => void }> = [];
      const addMaterial = <T extends { dispose: () => void }>(material: T) => {
        disposableMaterials.push(material);
        return material;
      };

      const makeRoundedRectShape = (width: number, height: number, radius: number) => {
        const x = -width / 2;
        const y = -height / 2;
        const shape = new THREE.Shape();
        shape.moveTo(x + radius, y);
        shape.lineTo(x + width - radius, y);
        shape.quadraticCurveTo(x + width, y, x + width, y + radius);
        shape.lineTo(x + width, y + height - radius);
        shape.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
        shape.lineTo(x + radius, y + height);
        shape.quadraticCurveTo(x, y + height, x, y + height - radius);
        shape.lineTo(x, y + radius);
        shape.quadraticCurveTo(x, y, x + radius, y);
        return shape;
      };

      const bendHandPlane = (geometry: import("three").PlaneGeometry) => {
        const position = geometry.getAttribute("position") as import("three").BufferAttribute;
        for (let index = 0; index < position.count; index += 1) {
          const x = position.getX(index);
          const y = position.getY(index);
          const cardCurve = y > -0.32 ? Math.cos(x * Math.PI * 0.72) * 0.025 : 0;
          const palmDepth = y < -0.28 ? Math.sin((x + 0.34) * Math.PI * 1.2) * 0.052 : 0;
          const lowerCurl = y < -0.56 ? Math.abs(y + 0.56) * 0.11 : 0;
          position.setZ(index, -0.052 + cardCurve + palmDepth + lowerCurl);
        }
        position.needsUpdate = true;
        geometry.computeVertexNormals();
        return geometry;
      };

      if (yellowScene) {
        const refereeGroup = new THREE.Group();
        refereeGroup.rotation.set(-0.08, -0.2, -0.065);
        root.add(refereeGroup);

        if (yellowHandMaterial) {
          const handGeometry = bendHandPlane(addGeometry(new THREE.PlaneGeometry(1.54, 2.08, 24, 32)));
          const hand = new THREE.Mesh(handGeometry, yellowHandMaterial);
          hand.position.set(0.02, -0.18, -0.045);
          hand.rotation.set(0.025, 0.035, 0.012);
          refereeGroup.add(hand);
        }

        const cardGroup = new THREE.Group();
        cardGroup.position.set(-0.015, 0.18, 0.09);
        cardGroup.rotation.set(-0.018, -0.045, -0.015);
        cardGroup.scale.setScalar(0.88);
        refereeGroup.add(cardGroup);

        const cardShape = makeRoundedRectShape(1.28, 1.86, 0.16);
        const cardGeometry = addGeometry(new THREE.ExtrudeGeometry(cardShape, {
          depth: 0.085,
          bevelEnabled: true,
          bevelSegments: 10,
          bevelSize: 0.025,
          bevelThickness: 0.026
        }));
        cardGeometry.center();
        const card = new THREE.Mesh(cardGeometry, yellowCardMaterial);
        cardGroup.add(card);

        const backPlate = new THREE.Mesh(addGeometry(new THREE.BoxGeometry(1.12, 1.68, 0.026)), yellowCardBackMaterial);
        backPlate.position.z = -0.066;
        backPlate.scale.set(0.98, 0.98, 1);
        cardGroup.add(backPlate);

        const sponsorPlate = new THREE.Mesh(addGeometry(new THREE.BoxGeometry(0.86, 0.86, 0.035)), whitePlateMaterial);
        sponsorPlate.position.set(0, 0.2, 0.076);
        cardGroup.add(sponsorPlate);

        const sponsorBadge = new THREE.Mesh(addGeometry(new THREE.PlaneGeometry(0.68, 0.68)), sponsorMaterial);
        sponsorBadge.position.set(0, 0.2, 0.098);
        cardGroup.add(sponsorBadge);

        const bottomPlate = new THREE.Mesh(addGeometry(new THREE.BoxGeometry(0.86, 0.2, 0.028)), whitePlateMaterial);
        bottomPlate.position.set(0, -0.58, 0.075);
        cardGroup.add(bottomPlate);

        const bottomBadge = new THREE.Mesh(addGeometry(new THREE.PlaneGeometry(0.68, 0.15)), sponsorMaterial);
        bottomBadge.position.set(0, -0.58, 0.096);
        cardGroup.add(bottomBadge);

        const topGlint = new THREE.Mesh(addGeometry(new THREE.BoxGeometry(1.05, 0.035, 0.01)), glintMaterial);
        topGlint.position.set(-0.04, 0.63, 0.11);
        topGlint.rotation.z = -0.34;
        cardGroup.add(topGlint);

        [
          [-0.48, 0.68],
          [0.48, 0.68],
          [-0.48, -0.74],
          [0.48, -0.74]
        ].forEach(([x, y]) => {
          const rivet = new THREE.Mesh(addGeometry(new THREE.SphereGeometry(0.038, 24, 16)), trophyMaterial);
          rivet.position.set(x, y, 0.105);
          cardGroup.add(rivet);
        });

        root.scale.setScalar(sceneType === "yellow_card_premium" ? 1.2 : 1.14);
      } else if (cupScene) {
        const trophyGroup = new THREE.Group();
        root.add(trophyGroup);

        const trophyBodyMaterial = addMaterial(new THREE.MeshPhysicalMaterial({
          color: silverAward ? 0xeaf5ff : 0xb90f18,
          roughness: silverAward ? 0.16 : 0.23,
          metalness: silverAward ? 0.76 : 0.52,
          clearcoat: 0.9,
          clearcoatRoughness: 0.08,
          reflectivity: silverAward ? 0.92 : 0.74,
          emissive: silverAward ? 0x07121a : 0x2a0004,
          emissiveIntensity: silverAward ? 0.08 : 0.12,
          flatShading: true
        }));
        const trophyRibMaterial = addMaterial(new THREE.MeshPhysicalMaterial({
          color: silverAward ? 0xffffff : 0xf04b3f,
          roughness: silverAward ? 0.12 : 0.18,
          metalness: silverAward ? 0.82 : 0.5,
          clearcoat: 0.86,
          clearcoatRoughness: 0.08,
          emissive: silverAward ? 0x0a151a : 0x3a0504,
          emissiveIntensity: 0.12
        }));
        const deepGrooveMaterial = addMaterial(new THREE.MeshBasicMaterial({
          color: silverAward ? 0x07121a : 0x240006,
          transparent: true,
          opacity: silverAward ? 0.34 : 0.42,
          depthWrite: false
        }));

        const height = 2.5;
        const yMin = -1.1;
        const zSquash = 0.58;
        const radialSegments = 18;
        const verticalSegments = 22;
        const radiusAt = (t: number) => {
          const lower = 0.52 - 0.25 * Math.min(t / 0.42, 1);
          const upper = 0.28 + 0.2 * Math.max((t - 0.42) / 0.58, 0);
          return (t < 0.42 ? lower : upper) + Math.sin(t * Math.PI * 4) * 0.018;
        };
        const yAt = (t: number) => yMin + height * t;
        const twistAt = (t: number) => (t - 0.5) * 0.28;
        const trophySurfacePoint = (t: number, angle: number, lift = 0) => {
          const radius = radiusAt(t) + lift;
          const theta = angle + twistAt(t);
          return new THREE.Vector3(Math.cos(theta) * radius, yAt(t), Math.sin(theta) * radius * zSquash);
        };

        const bodyGeometry = new THREE.BufferGeometry();
        const vertices: number[] = [];
        const indices: number[] = [];
        for (let yIndex = 0; yIndex <= verticalSegments; yIndex += 1) {
          const t = yIndex / verticalSegments;
          for (let segment = 0; segment < radialSegments; segment += 1) {
            const angle = (segment / radialSegments) * Math.PI * 2;
            const point = trophySurfacePoint(t, angle);
            vertices.push(point.x, point.y, point.z);
          }
        }
        for (let yIndex = 0; yIndex < verticalSegments; yIndex += 1) {
          for (let segment = 0; segment < radialSegments; segment += 1) {
            const current = yIndex * radialSegments + segment;
            const next = yIndex * radialSegments + ((segment + 1) % radialSegments);
            const above = (yIndex + 1) * radialSegments + segment;
            const aboveNext = (yIndex + 1) * radialSegments + ((segment + 1) % radialSegments);
            indices.push(current, above, next, next, above, aboveNext);
          }
        }
        bodyGeometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
        bodyGeometry.setIndex(indices);
        bodyGeometry.computeVertexNormals();
        const body = new THREE.Mesh(addGeometry(bodyGeometry), trophyBodyMaterial);
        trophyGroup.add(body);

        const topRadius = radiusAt(1);
        const topRim = new THREE.Mesh(addGeometry(new THREE.TorusGeometry(topRadius, 0.034, 12, 96)), trophyMaterial);
        topRim.position.y = yAt(1);
        topRim.rotation.x = Math.PI / 2;
        topRim.scale.z = zSquash;
        trophyGroup.add(topRim);

        const innerTop = new THREE.Mesh(addGeometry(new THREE.CircleGeometry(topRadius * 0.92, 72)), darkMaterial);
        innerTop.position.y = yAt(1) + 0.004;
        innerTop.rotation.x = -Math.PI / 2;
        innerTop.scale.y = zSquash;
        trophyGroup.add(innerTop);

        const bottomCrown = new THREE.Mesh(addGeometry(new THREE.CylinderGeometry(0.46, 0.58, 0.16, radialSegments)), trophyMaterial);
        bottomCrown.position.y = -1.18;
        bottomCrown.scale.z = zSquash;
        trophyGroup.add(bottomCrown);

        const baseTop = new THREE.Mesh(addGeometry(new THREE.CylinderGeometry(0.56, 0.7, 0.2, radialSegments)), darkMaterial);
        baseTop.position.y = -1.36;
        baseTop.scale.z = 0.62;
        trophyGroup.add(baseTop);

        const baseFoot = new THREE.Mesh(addGeometry(new THREE.CylinderGeometry(0.72, 0.84, 0.18, radialSegments)), trophyShadowMaterial);
        baseFoot.position.y = -1.54;
        baseFoot.scale.z = 0.62;
        trophyGroup.add(baseFoot);

        const baseLip = new THREE.Mesh(addGeometry(new THREE.TorusGeometry(0.73, 0.04, 12, 96)), trophyMaterial);
        baseLip.position.y = -1.45;
        baseLip.rotation.x = Math.PI / 2;
        baseLip.scale.z = 0.62;
        trophyGroup.add(baseLip);

        const neckRing = new THREE.Mesh(addGeometry(new THREE.TorusGeometry(0.42, 0.024, 10, 86)), trophyMaterial);
        neckRing.position.y = -0.98;
        neckRing.rotation.x = Math.PI / 2;
        neckRing.scale.z = zSquash;
        trophyGroup.add(neckRing);

        const addLatticeRib = (angleOffset: number, direction: 1 | -1, material: import("three").Material, thickness = 0.012) => {
          const points: import("three").Vector3[] = [];
          for (let index = 0; index <= 36; index += 1) {
            const t = index / 36;
            const angle = Math.PI / 2 + angleOffset + direction * (t - 0.5) * 1.08;
            points.push(trophySurfacePoint(t, angle, 0.022));
          }
          const rib = new THREE.Mesh(addGeometry(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 72, thickness, 6, false)), material);
          trophyGroup.add(rib);
        };

        [-0.5, -0.18, 0.18, 0.5].forEach((offset) => {
          addLatticeRib(offset, 1, trophyRibMaterial, 0.012);
          addLatticeRib(offset, -1, deepGrooveMaterial, 0.009);
        });
        [-0.36, 0, 0.36].forEach((offset) => {
          addLatticeRib(offset, -1, trophyRibMaterial, 0.01);
        });

        const placeSurfaceDecal = (width: number, heightPx: number, t: number, angle: number, lift = 0.038) => {
          const decal = new THREE.Mesh(addGeometry(new THREE.PlaneGeometry(width, heightPx)), trophyLogoMaterial);
          const point = trophySurfacePoint(t, angle, lift);
          decal.position.copy(point);
          decal.rotation.set(-0.035, Math.PI / 2 - (angle + twistAt(t)), 0);
          trophyGroup.add(decal);
          return decal;
        };

        const mainDecal = placeSurfaceDecal(0.58, 0.58, 0.55, Math.PI / 2, 0.05);
        mainDecal.scale.set(1.12, 0.98, 1);
        placeSurfaceDecal(0.34, 0.34, 0.78, Math.PI / 2 - 0.46, 0.044);
        placeSurfaceDecal(0.34, 0.34, 0.34, Math.PI / 2 + 0.46, 0.044);

        const baseDecal = new THREE.Mesh(addGeometry(new THREE.PlaneGeometry(0.74, 0.2)), trophyLogoMaterial);
        baseDecal.position.set(0, -1.39, 0.44);
        baseDecal.rotation.x = -0.08;
        trophyGroup.add(baseDecal);

        [
          [-0.23, 0.62, 0.33, 0.12, 1.14],
          [0.2, -0.03, 0.31, -0.13, 0.95],
          [-0.16, -0.72, 0.28, 0.09, 0.82]
        ].forEach(([x, y, z, rot, scale]) => {
          const glint = new THREE.Mesh(addGeometry(new THREE.PlaneGeometry(0.045, 0.68)), glintMaterial);
          glint.position.set(x, y, z);
          glint.rotation.set(0.12, 0.06, rot);
          glint.scale.y = scale;
          trophyGroup.add(glint);
        });

        trophyGroup.rotation.set(-0.05, 0, 0);
        root.scale.setScalar(1.2);
      } else if (medalScene) {
        const medalGroup = new THREE.Group();
        root.add(medalGroup);

        const medalBody = new THREE.Mesh(addGeometry(new THREE.CylinderGeometry(0.94, 0.94, 0.18, 120)), trophyMaterial);
        medalBody.rotation.x = Math.PI / 2;
        medalGroup.add(medalBody);

        const outerRim = new THREE.Mesh(addGeometry(new THREE.TorusGeometry(0.95, 0.065, 18, 120)), trophyMaterial);
        medalGroup.add(outerRim);

        const innerRim = new THREE.Mesh(addGeometry(new THREE.TorusGeometry(0.78, 0.028, 12, 100)), trophyShadowMaterial);
        innerRim.position.z = 0.08;
        medalGroup.add(innerRim);

        const sponsorDiscBack = new THREE.Mesh(addGeometry(new THREE.CircleGeometry(0.9, 96)), darkMaterial);
        sponsorDiscBack.position.z = 0.106;
        medalGroup.add(sponsorDiscBack);

        const sponsorDisc = new THREE.Mesh(addGeometry(new THREE.CircleGeometry(0.82, 96)), sponsorMaterial);
        sponsorDisc.position.z = 0.142;
        medalGroup.add(sponsorDisc);

        const backSponsorDiscBack = new THREE.Mesh(addGeometry(new THREE.CircleGeometry(0.9, 96)), darkMaterial);
        backSponsorDiscBack.position.z = -0.106;
        backSponsorDiscBack.rotation.y = Math.PI;
        medalGroup.add(backSponsorDiscBack);

        const backSponsorDisc = new THREE.Mesh(addGeometry(new THREE.CircleGeometry(0.82, 96)), sponsorMaterial);
        backSponsorDisc.position.z = -0.142;
        backSponsorDisc.rotation.y = Math.PI;
        medalGroup.add(backSponsorDisc);

        const numberTextCanvas = document.createElement("canvas");
        numberTextCanvas.width = 512;
        numberTextCanvas.height = 256;
        const numberCtx = numberTextCanvas.getContext("2d");
        if (numberCtx) {
          numberCtx.clearRect(0, 0, 512, 256);
          numberCtx.fillStyle = "rgba(5, 14, 20, .82)";
          numberCtx.beginPath();
          numberCtx.roundRect(76, 70, 360, 116, 44);
          numberCtx.fill();
          numberCtx.strokeStyle = silverAward ? "rgba(228, 240, 248, .94)" : "rgba(255, 228, 129, .92)";
          numberCtx.lineWidth = 8;
          numberCtx.stroke();
          numberCtx.fillStyle = silverAward ? "#eef8ff" : "#ffe47f";
          numberCtx.font = "900 74px system-ui, sans-serif";
          numberCtx.textAlign = "center";
          numberCtx.textBaseline = "middle";
          numberCtx.fillText("#1", 256, 128);
        }
        const numberTexture = new THREE.CanvasTexture(numberTextCanvas);
        numberTexture.colorSpace = THREE.SRGBColorSpace;
        const numberMaterial = new THREE.MeshBasicMaterial({ map: numberTexture, transparent: true });
        const numberPlate = new THREE.Mesh(addGeometry(new THREE.PlaneGeometry(0.98, 0.48)), numberMaterial);
        numberPlate.position.set(0, -0.86, 0.17);
        numberPlate.userData.material = numberMaterial;
        medalGroup.add(numberPlate);

        const topRing = new THREE.Mesh(addGeometry(new THREE.TorusGeometry(0.2, 0.033, 12, 48)), trophyMaterial);
        topRing.position.set(0, 1.02, 0.02);
        medalGroup.add(topRing);

        const ribbonMaterialA = new THREE.MeshPhysicalMaterial({
          color: 0x0b1723,
          roughness: 0.38,
          metalness: 0.08,
          clearcoat: 0.5
        });
        const ribbonMaterialB = new THREE.MeshPhysicalMaterial({
          color: 0x26e6ee,
          roughness: 0.34,
          metalness: 0.12,
          clearcoat: 0.55
        });
        const leftRibbon = new THREE.Mesh(addGeometry(new THREE.BoxGeometry(0.26, 1.08, 0.075)), ribbonMaterialA);
        leftRibbon.position.set(-0.17, 1.56, -0.02);
        leftRibbon.rotation.z = 0.22;
        leftRibbon.userData.material = ribbonMaterialA;
        medalGroup.add(leftRibbon);
        const rightRibbon = new THREE.Mesh(addGeometry(new THREE.BoxGeometry(0.26, 1.08, 0.075)), ribbonMaterialB);
        rightRibbon.position.set(0.17, 1.56, -0.025);
        rightRibbon.rotation.z = -0.22;
        rightRibbon.userData.material = ribbonMaterialB;
        medalGroup.add(rightRibbon);

        root.scale.setScalar(1.24);
      } else if (sceneType === "match_ready") {
        const watch = new THREE.Mesh(addGeometry(new THREE.CylinderGeometry(0.86, 0.86, 0.24, 72)), darkMaterial);
        watch.rotation.x = Math.PI / 2;
        root.add(watch);
        const bezel = new THREE.Mesh(addGeometry(new THREE.TorusGeometry(0.86, 0.06, 18, 80)), goldMaterial);
        root.add(bezel);
        const face = new THREE.Mesh(addGeometry(new THREE.CircleGeometry(0.68, 64)), sponsorMaterial);
        face.position.z = 0.14;
        root.add(face);
        const whistle = new THREE.Mesh(addGeometry(new THREE.CapsuleGeometry(0.34, 0.62, 12, 24)), goldMaterial);
        whistle.position.set(-0.92, -0.64, 0.08);
        whistle.rotation.set(0.48, 0.3, -0.7);
        root.add(whistle);
        root.scale.setScalar(1.08);
      } else if (sceneType === "fulbito_tv_fans") {
        const phoneGroup = new THREE.Group();
        root.add(phoneGroup);

        const phone = new THREE.Mesh(addGeometry(new THREE.BoxGeometry(2.72, 1.48, 0.16, 4, 4, 1)), darkMaterial);
        phone.position.set(0, 0.06, 0);
        phoneGroup.add(phone);

        const phoneRim = new THREE.Mesh(addGeometry(new THREE.BoxGeometry(2.86, 1.62, 0.08, 4, 4, 1)), goldMaterial);
        phoneRim.position.set(0, 0.06, -0.055);
        phoneRim.scale.set(1, 1, 0.72);
        phoneGroup.add(phoneRim);

        const screen = new THREE.Mesh(addGeometry(new THREE.PlaneGeometry(2.48, 1.18)), liveScreenMaterial);
        screen.position.set(0, 0.06, 0.091);
        phoneGroup.add(screen);

        const cameraLens = new THREE.Mesh(addGeometry(new THREE.CircleGeometry(0.075, 32)), trophyShadowMaterial);
        cameraLens.position.set(-1.22, 0.58, 0.108);
        phoneGroup.add(cameraLens);

        const handGroup = new THREE.Group();
        handGroup.position.set(-0.24, -0.8, -0.06);
        phoneGroup.add(handGroup);
        const palm = new THREE.Mesh(addGeometry(new THREE.CapsuleGeometry(0.34, 0.72, 12, 28)), skinMaterial);
        palm.rotation.set(0.12, 0, Math.PI / 2.15);
        palm.position.set(-0.1, -0.2, -0.1);
        handGroup.add(palm);
        [-0.78, -0.36, 0.06, 0.48].forEach((x, index) => {
          const finger = new THREE.Mesh(addGeometry(new THREE.CapsuleGeometry(0.07, 0.54 + index * 0.03, 10, 20)), skinMaterial);
          finger.rotation.set(0.42, 0.04, -0.18);
          finger.position.set(x, 0.08 + index * 0.01, 0.04);
          handGroup.add(finger);
        });
        const thumb = new THREE.Mesh(addGeometry(new THREE.CapsuleGeometry(0.085, 0.62, 10, 20)), skinMaterial);
        thumb.rotation.set(0.22, -0.45, 0.92);
        thumb.position.set(1.05, -0.12, 0.08);
        handGroup.add(thumb);

        const heartMaterial = new THREE.MeshBasicMaterial({ color: 0xff315a, transparent: true, opacity: 0.92 });
        const heartShape = new THREE.Shape();
        heartShape.moveTo(0, 0.12);
        heartShape.bezierCurveTo(-0.32, -0.11, -0.18, -0.38, 0, -0.2);
        heartShape.bezierCurveTo(0.18, -0.38, 0.32, -0.11, 0, 0.12);
        [
          [1.24, 0.7, 0.2, -0.15],
          [1.36, 0.3, 0.14, 0.08],
          [1.18, -0.16, 0.16, -0.22],
          [1.36, -0.56, 0.12, 0.16]
        ].forEach(([x, y, scale, rot]) => {
          const heart = new THREE.Mesh(addGeometry(new THREE.ShapeGeometry(heartShape)), heartMaterial);
          heart.position.set(x, y, 0.16);
          heart.rotation.z = rot;
          heart.scale.setScalar(scale);
          heart.userData.material = heartMaterial;
          phoneGroup.add(heart);
        });

        const liveDotMaterial = new THREE.MeshBasicMaterial({ color: 0xff315a });
        const liveDot = new THREE.Mesh(addGeometry(new THREE.SphereGeometry(0.055, 24, 16)), liveDotMaterial);
        liveDot.position.set(1.04, 0.52, 0.16);
        liveDot.userData.material = liveDotMaterial;
        phoneGroup.add(liveDot);

        phoneGroup.rotation.set(-0.08, -0.18, -0.08);
        root.scale.setScalar(1.06);
      } else {
        const ball = new THREE.Mesh(addGeometry(new THREE.SphereGeometry(1.18, 96, 64)), ballMaterial);
        ball.rotation.set(-0.16, -0.32, 0.08);
        root.add(ball);
      }

      const rimLight = new THREE.DirectionalLight(0x5df4ff, 2.25);
      rimLight.position.set(-3.2, 2.4, 4);
      scene.add(rimLight);
      const keyLight = new THREE.DirectionalLight(0xffdf84, 2.6);
      keyLight.position.set(3.4, 3.1, 4.8);
      scene.add(keyLight);
      const ambient = new THREE.AmbientLight(0xffffff, 0.9);
      scene.add(ambient);
      if (awardScene) {
        const trophyGlow = new THREE.PointLight(0xeaf7ff, 2.5, 5.8);
        trophyGlow.position.set(0.2, 1.25, 2.2);
        scene.add(trophyGlow);
        const coolEdge = new THREE.PointLight(0x4ef5ff, 1.25, 4.2);
        coolEdge.position.set(-1.7, 0.7, 2.1);
        scene.add(coolEdge);
        const frontFill = new THREE.PointLight(silverAward ? 0xf4fbff : 0xffefbd, cupScene ? 2.9 : 1.35, 5.5);
        frontFill.position.set(0, 0.12, 3.1);
        scene.add(frontFill);
      }

      const resize = () => {
        const rect = mount.getBoundingClientRect();
        const width = Math.max(240, Math.round(rect.width || mount.clientWidth || 240));
        const height = Math.max(240, Math.round(rect.height || mount.clientHeight || width));
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        renderer.render(scene, camera);
      };
      resize();
      const observer = new ResizeObserver(resize);
      observer.observe(mount);

      let frame = 0;
      const animate = () => {
        if (cancelled) return;
        frame = window.requestAnimationFrame(animate);
        const now = performance.now();
        if (medalScene) {
          root.rotation.y = Math.sin(now * 0.00028) * ((120 * Math.PI) / 180);
        } else if (cupScene) {
          root.rotation.y = Math.sin(now * 0.00028) * 0.16;
        } else if (yellowScene) {
          root.rotation.y = Math.sin(now * 0.00072) * 0.45;
        } else if (sceneType === "fulbito_tv_fans") {
          root.rotation.y = Math.sin(now * 0.00075) * 0.34;
        } else {
          root.rotation.y += sceneType === "official_ball" ? 0.0105 : 0.0072;
        }
        root.rotation.x = -0.08 + Math.sin(now * 0.001) * 0.035;
        root.rotation.z = Math.sin(now * 0.0008) * 0.022;
        renderer.render(scene, camera);
      };
      animate();

      cleanup = () => {
        cancelled = true;
        window.cancelAnimationFrame(frame);
        observer.disconnect();
        disposableGeometries.forEach((geometry) => geometry.dispose());
        disposableMaterials.forEach((material) => material.dispose());
        ballMaterial.dispose();
        goldMaterial.dispose();
        trophyMaterial.dispose();
        trophyShadowMaterial.dispose();
        darkMaterial.dispose();
        sponsorMaterial.dispose();
        trophyLogoMaterial.dispose();
        liveScreenMaterial.dispose();
        skinMaterial.dispose();
        yellowCardMaterial.dispose();
        yellowCardBackMaterial.dispose();
        whitePlateMaterial.dispose();
        glintMaterial.dispose();
        yellowHandMaterial?.dispose();
        root.children.forEach((child) => {
          const extraMaterial = child.userData.material;
          if (extraMaterial && typeof extraMaterial.dispose === "function") extraMaterial.dispose();
        });
        texture.dispose();
        bumpTexture.dispose();
        sponsorTexture.dispose();
        trophyLogoTexture.dispose();
        liveScreenTexture.dispose();
        yellowHandTexture?.dispose();
        renderer.dispose();
        renderer.domElement.remove();
      };
    }

    void mountShowpiece();
    return () => {
      cancelled = true;
      cleanup();
    };
  }, [advertiserName, logoUrl, sceneType]);

  return <div className={`sponsor-splash__showpiece3d sponsor-splash__showpiece3d--${sceneType}`} ref={mountRef} aria-label={`Pieza 3D auspiciada por ${advertiserName}`} />;
}

export function SponsorSplashOverlay({
  campaigns,
  enabled,
  onVisibilityChange,
  triggerKey,
  userId
}: {
  campaigns: AdCampaign[];
  enabled: boolean;
  onVisibilityChange?: (visible: boolean) => void;
  triggerKey: number;
  userId?: string | null;
}) {
  const [campaign, setCampaign] = useState<AdCampaign | null>(null);
  const [scene, setScene] = useState<SponsorSplashScene>("yellow_card");
  const [secondsLeft, setSecondsLeft] = useState(0);
  const loggedImpressionRef = useRef("");
  const shownTriggerRef = useRef<number | null>(null);

  const logEvent = useCallback(async (activeCampaign: AdCampaign, eventType: "impression" | "click" | "dismiss") => {
    if (activeCampaign.id.startsWith("fallback-")) return;
    try {
      const anonId = getSponsorDeviceId();
      const supabase = await getBrowserSupabaseClient();
      await supabase.from("ad_campaign_events").insert({
        campaign_id: activeCampaign.id,
        anon_id: anonId,
        event_type: eventType,
        placement: "sponsor_splash",
        source_path: `${window.location.pathname}${window.location.search}`,
        metadata: {
          advertiserName: activeCampaign.advertiser_name,
          userLoggedIn: Boolean(userId)
        }
      });
    } catch {
      // Ad metrics must never block the product flow.
    }
  }, [userId]);

  useEffect(() => {
    const previewMode = isSponsorPreviewMode();
    if ((!enabled && !previewMode) || campaign) return;
    if (!previewMode && shownTriggerRef.current === triggerKey) return;
    const splashCampaigns = campaigns.filter((item) => item.splash_enabled || ["sponsor_splash", "both"].includes(item.placement));
    const candidates = splashCampaigns.length ? splashCampaigns : [createFallbackSponsorSplashCampaign()];
    const deviceId = getSponsorDeviceId();
    const userKey = userId ?? deviceId;
    const eligible = previewMode ? candidates[0] : pickSponsorSplashCampaign(candidates, userKey);
    if (!eligible) return;
    shownTriggerRef.current = triggerKey;
    if (!previewMode) markSponsorSplashShown(eligible, userKey);
    setScene(pickSponsorSplashScene());
    setCampaign(eligible);
    onVisibilityChange?.(true);
    setSecondsLeft(Math.max(0, eligible.splash_close_after_seconds ?? 5));
    window.setTimeout(() => playSponsorSound(eligible.splash_sound_variant ?? "stadium_whistle"), 120);
  }, [campaign, campaigns, enabled, onVisibilityChange, triggerKey, userId]);

  useEffect(() => {
    if (!campaign || loggedImpressionRef.current === campaign.id) return;
    loggedImpressionRef.current = campaign.id;
    void logEvent(campaign, "impression");
  }, [campaign, logEvent]);

  useEffect(() => {
    if (!campaign || secondsLeft <= 0) return;
    const timer = window.setTimeout(() => setSecondsLeft((current) => Math.max(0, current - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [campaign, secondsLeft]);

  if (!campaign) return null;

  const logoUrl = campaign.splash_creative_url || campaign.logo_url;
  const closeAllowed = secondsLeft <= 0;
  const creativeScale = sponsorCreativeScale(campaign);
  const creativeAnimation = sponsorCreativeAnimation(campaign);
  const creativeStyle = { "--sponsor-creative-scale": creativeScale } as CSSProperties;
  const sceneLabel = sponsorSplashSceneLabel(scene);
  const sceneImageUrl = sponsorSplashSceneImage(scene);
  const isYellowScene = isYellowSponsorScene(scene);
  const isThreeSponsorScene = scene === "official_ball" || isOfficialAwardScene(scene);

  function visitSponsor() {
    if (!campaign) return;
    void logEvent(campaign, "click");
    if (campaign.target_url) window.open(campaign.target_url, "_blank", "noopener,noreferrer");
  }

  function closeSponsor() {
    if (!campaign || !closeAllowed) return;
    void logEvent(campaign, "dismiss");
    setCampaign(null);
    onVisibilityChange?.(false);
  }

  return (
    <section className={`sponsor-splash sponsor-splash--${scene}`} aria-label={`Auspicia Fulbito Arena: ${campaign.advertiser_name}`} aria-modal="true" role="dialog">
      <button className="sponsor-splash__hitbox" onClick={visitSponsor} type="button" aria-label={`Abrir sponsor ${campaign.advertiser_name}`} />
      <span className="sponsor-splash__beam sponsor-splash__beam--left" aria-hidden="true" />
      <span className="sponsor-splash__beam sponsor-splash__beam--right" aria-hidden="true" />
      <article className="sponsor-splash__card">
        <div className="sponsor-splash__match-ribbon">
          <span className="sponsor-splash__eyebrow">Auspicia Fulbito Arena</span>
          <span>Publicidad oficial</span>
        </div>
        <div className={`sponsor-splash__stage sponsor-splash__stage--${scene}`} aria-hidden="true">
          <div className={`sponsor-splash__scene sponsor-splash__scene--${scene}`}>
            <img alt="" className="sponsor-splash__photo" src={sceneImageUrl} />
          </div>
          <img alt="" className="sponsor-splash__fubia-sticker" src="/assets/fubia-2026-ball-brand.webp" />
          <span className="sponsor-splash__card-aura" />
          <div className={`sponsor-splash__brand sponsor-splash__brand--${creativeAnimation}`} style={creativeStyle}>
            <span className="sponsor-splash__card-label">Sponsor</span>
            {logoUrl ? <img alt="" src={logoUrl} /> : <Megaphone size={46} />}
            <span className="sponsor-splash__card-footer">Fulbito Arena</span>
          </div>
          {scene === "match_ready" && !isThreeSponsorScene ? (
            <div className={`sponsor-splash__match-ad sponsor-splash__match-ad--${creativeAnimation}`} style={creativeStyle}>
              <span className="sponsor-splash__match-ad-kicker">Sponsor</span>
              <div className="sponsor-splash__match-ad-logo">
                {logoUrl ? <img alt="" src={logoUrl} /> : <Megaphone size={32} />}
              </div>
              <strong>{campaign.advertiser_name}</strong>
            </div>
          ) : null}
          {isYellowScene ? (
            <div className={`sponsor-splash__yellow-photo sponsor-splash__yellow-photo--${creativeAnimation}`} style={creativeStyle}>
              <span className="sponsor-splash__yellow-photo-shadow" />
              <img alt="" className="sponsor-splash__yellow-photo-hand" src="/assets/sponsor-yellow-card-hand.webp" />
              <div className="sponsor-splash__yellow-photo-decal">
                {logoUrl ? <img alt="" src={logoUrl} /> : <span>{campaign.advertiser_name}</span>}
              </div>
              <span className="sponsor-splash__yellow-photo-gloss" />
            </div>
          ) : null}
          {isThreeSponsorScene ? <SponsorShowpiece3D logoUrl={logoUrl} advertiserName={campaign.advertiser_name} sceneType={scene} /> : null}
        </div>
        <div className="sponsor-splash__copy">
          <span className="sponsor-splash__presented">{sceneLabel}</span>
          <strong>{campaign.advertiser_name}</strong>
          <h2>{campaign.headline}</h2>
          {campaign.body ? <p>{campaign.body}</p> : null}
        </div>
        <button className="sponsor-splash__cta" onClick={visitSponsor} type="button">
          <SponsorTargetIcon url={campaign.target_url} />
          <span>{campaign.splash_cta_label || sponsorDefaultCta(campaign.target_url)}</span>
          <ExternalLink size={17} />
        </button>
        <small>{closeAllowed ? "Ya podes cerrar este sponsor." : `Podes cerrarlo en ${secondsLeft}s`}</small>
      </article>
      <button className="sponsor-splash__close" disabled={!closeAllowed} onClick={closeSponsor} type="button" aria-label="Cerrar publicidad">
        {closeAllowed ? <X size={22} /> : secondsLeft}
      </button>
    </section>
  );
}

