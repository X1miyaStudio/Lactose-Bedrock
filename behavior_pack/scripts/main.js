import {
  world,
  system,
  GameMode,
  CommandPermissionLevel,
  CustomCommandStatus
} from "@minecraft/server";
import { ModalFormData, FormCancelationReason } from "@minecraft/server-ui";

const PROP_MODE = "x1_lac_mode";           // 0=soft, 1=default, 2=spicy
const PROP_CHALLENGE = "x1_lac_challenge";
const PROP_LANG = "x1_lac_lang";

const P_TOL = "x1_lac_tol";               // 0..100
const P_DRANK = "x1_lac_drank";
const P_REACT = "x1_lac_react";
const P_LAST_TICK = "x1_lac_last";

const MSG = {
  en: {
    safeMilk: "§b[Lactose] §aClean, gentle lactose-free milk! Effects cleared safely.",
    safeCake: "§b[Lactose] §aDelicious lactose-free cake — zero stomach trouble!",
    lucky: "§a[Lactose] Lucky digestion! Your stomach handled the dairy smoothly.",
    mild: (tol) => `§e[Lactose] Mild stomach rumble... (Tolerance: ${tol}%)`,
    moderate: (tol) => `§6[Lactose] Lactose reaction! Your stomach churns... (Tolerance: ${tol}%)`,
    severe: (tol) => `§c§l[Lactose] Dairy Disaster! Too much lactose! (Tolerance: ${tol}%)`,
    stats: (tol, drank, react, modeName) =>
      `§b§l[Lactose Stats] §rTolerance: §a${tol}% §7| §fDairy consumed: §e${drank} §7| §fReactions: §c${react} §7| §fMode: §b${modeName}`,
    modes: ["Soft", "Default", "Spicy"],
    uiTitle: "Lactose Intolerance Settings",
    uiMode: "Difficulty Profile",
    uiChallenge: "Challenge Mode (Stronger Reactions)",
    uiLang: "Language",
    uiReset: "Reset My Personal Tolerance",
    saved: "§b[Lactose] §aSettings saved!",
    playerOnly: "This command can only be run by a player."
  },
  ru: {
    safeMilk: "§b[Lactose] §aНежное безлактозное молоко! Эффекты сняты без последствий.",
    safeCake: "§b[Lactose] §aВкусный безлактозный торт — желудок доволен!",
    lucky: "§a[Lactose] Удачное пищеварение! Молочка усвоилась без проблем.",
    mild: (tol) => `§e[Lactose] Лёгкое урчание в животе... (Толерантность: ${tol}%)`,
    moderate: (tol) => `§6[Lactose] Реакция на лактозу! Живот крутит... (Толерантность: ${tol}%)`,
    severe: (tol) => `§c§l[Lactose] Молочная катастрофа! Перебор лактозы! (Толерантность: ${tol}%)`,
    stats: (tol, drank, react, modeName) =>
      `§b§l[Статистика Lactose] §rТолерантность: §a${tol}% §7| §fМолочки выпито: §e${drank} §7| §fРеакций: §c${react} §7| §fРежим: §b${modeName}`,
    modes: ["Мягкий (Soft)", "Стандарт (Default)", "Острый (Spicy)"],
    uiTitle: "Настройки Lactose Intolerance",
    uiMode: "Профиль сложности",
    uiChallenge: "Режим челленджа (усиленные реакции)",
    uiLang: "Язык",
    uiReset: "Сбросить мою толерантность",
    saved: "§b[Lactose] §aНастройки сохранены!",
    playerOnly: "Эту команду может выполнять только игрок."
  }
};

function getWorldCfg() {
  const m = world.getDynamicProperty(PROP_MODE);
  const mode = typeof m === "number" ? Math.max(0, Math.min(2, m)) : 1;
  const challenge = world.getDynamicProperty(PROP_CHALLENGE) === true;
  const lang = world.getDynamicProperty(PROP_LANG) === "ru" ? "ru" : "en";
  return { mode, challenge, lang };
}

function getPlayerStats(player) {
  const tol = Number(player.getDynamicProperty(P_TOL) ?? 15);
  const drank = Number(player.getDynamicProperty(P_DRANK) ?? 0);
  const react = Number(player.getDynamicProperty(P_REACT) ?? 0);
  const last = Number(player.getDynamicProperty(P_LAST_TICK) ?? -99999);
  return { tol, drank, react, last };
}

function triggerLactoseReaction(player, intensityFactor = 1.0) {
  const gm = player.getGameMode();
  if (gm === GameMode.Creative || gm === GameMode.Spectator) return;

  const cfg = getWorldCfg();
  const t = MSG[cfg.lang];
  const st = getPlayerStats(player);
  const now = system.currentTick;
  const isSpam = (now - st.last) < 600; // < 30 seconds since last dairy

  let newTol = st.tol;
  if (isSpam) {
    newTol = Math.max(0, newTol - 8);
  } else {
    newTol = Math.min(100, newTol + (cfg.mode === 0 ? 8 : cfg.mode === 1 ? 5 : 3));
  }

  player.setDynamicProperty(P_TOL, newTol);
  player.setDynamicProperty(P_DRANK, st.drank + 1);
  player.setDynamicProperty(P_LAST_TICK, now);

  // Lucky digestion chance scales with tolerance
  const luckyChance = Math.min(0.65, 0.08 + (newTol / 100) * 0.55) * (cfg.challenge ? 0.5 : 1.0);
  if (!isSpam && Math.random() < luckyChance) {
    player.onScreenDisplay.setActionBar(t.lucky);
    player.addEffect("speed", 160, { amplifier: 0, showParticles: false });
    player.playSound("random.levelup", { volume: 0.45, pitch: 1.4 });
    return;
  }

  player.setDynamicProperty(P_REACT, st.react + 1);

  const severityScore =
    ((100 - newTol) / 100) *
    (cfg.mode === 0 ? 0.65 : cfg.mode === 1 ? 1.0 : 1.45) *
    (cfg.challenge ? 1.35 : 1.0) *
    (isSpam ? 1.5 : 1.0) *
    intensityFactor;

  try {
    player.dimension.spawnParticle("minecraft:villager_angry", {
      x: player.location.x,
      y: player.location.y + 1.4,
      z: player.location.z
    });
  } catch {}

  if (severityScore < 0.55) {
    player.addEffect("hunger", 160, { amplifier: 0 });
    player.playSound("random.burp", { volume: 0.7, pitch: 0.9 });
    player.onScreenDisplay.setActionBar(t.mild(newTol));
  } else if (severityScore < 1.1) {
    player.addEffect("nausea", 220, { amplifier: 0 });
    player.addEffect("hunger", 260, { amplifier: 1 });
    player.addEffect("slowness", 180, { amplifier: 0 });
    player.playSound("mob.slime.squish", { volume: 0.75, pitch: 0.7 });
    player.onScreenDisplay.setActionBar(t.moderate(newTol));
  } else {
    player.addEffect("nausea", 340, { amplifier: 1 });
    player.addEffect("hunger", 360, { amplifier: 2 });
    player.addEffect("slowness", 260, { amplifier: 1 });
    player.addEffect("poison", 140, { amplifier: 0 });
    player.playSound("mob.witch.drink", { volume: 0.85, pitch: 0.65 });
    player.onScreenDisplay.setActionBar(t.severe(newTol));
  }
}

// Milk bucket + Lactose-Free Milk & Cake consumption
world.afterEvents.itemCompleteUse.subscribe((ev) => {
  const player = ev.source;
  const item = ev.itemStack;
  if (!player || !item) return;
  const t = MSG[getWorldCfg().lang];

  if (item.typeId === "minecraft:milk_bucket") {
    // Milk bucket clears effects right as it finishes, so apply reaction 2 ticks later!
    system.runTimeout(() => {
      if (player.isValid) triggerLactoseReaction(player, 1.0);
    }, 2);
  } else if (item.typeId === "x1miya:lactose_free_milk") {
    for (const ef of player.getEffects()) {
      try { player.removeEffect(ef.typeId); } catch {}
    }
    player.addEffect("regeneration", 80, { amplifier: 0, showParticles: false });
    player.playSound("random.drink", { volume: 0.6, pitch: 1.25 });
    player.onScreenDisplay.setActionBar(t.safeMilk);
  } else if (item.typeId === "x1miya:lactose_free_cake") {
    player.playSound("random.eat", { volume: 0.6, pitch: 1.15 });
    player.onScreenDisplay.setActionBar(t.safeCake);
  }
});

// Eating vanilla placed Cake triggers milder lactose reaction
const cakeCooldown = new Map();
world.afterEvents.playerInteractWithBlock.subscribe((ev) => {
  if (!ev.block || ev.block.typeId !== "minecraft:cake") return;
  const player = ev.player;
  if (!player) return;
  const now = system.currentTick;
  if ((cakeCooldown.get(player.id) ?? -999) + 12 > now) return;
  cakeCooldown.set(player.id, now);
  triggerLactoseReaction(player, 0.55);
});

function showLactoseMenu(player, retriesLeft = 20) {
  const cfg = getWorldCfg();
  const st = getPlayerStats(player);
  const t = MSG[cfg.lang];

  player.sendMessage(t.stats(st.tol, st.drank, st.react, t.modes[cfg.mode]));

  const form = new ModalFormData()
    .title(t.uiTitle)
    .dropdown(t.uiMode, t.modes, { defaultValueIndex: cfg.mode })
    .toggle(t.uiChallenge, { defaultValue: cfg.challenge })
    .dropdown(t.uiLang, ["English", "Русский"], { defaultValueIndex: cfg.lang === "ru" ? 1 : 0 })
    .toggle(t.uiReset, { defaultValue: false });

  form.show(player).then((res) => {
    if (res.canceled) {
      if (res.cancelationReason === FormCancelationReason.UserBusy && retriesLeft > 0) {
        system.runTimeout(() => showLactoseMenu(player, retriesLeft - 1), 5);
      }
      return;
    }
    if (!res.formValues) return;
    const [modeIdx, challenge, langIdx, resetMe] = res.formValues;
    const newLang = langIdx === 1 ? "ru" : "en";
    world.setDynamicProperty(PROP_MODE, Number(modeIdx));
    world.setDynamicProperty(PROP_CHALLENGE, Boolean(challenge));
    world.setDynamicProperty(PROP_LANG, newLang);
    if (resetMe) {
      player.setDynamicProperty(P_TOL, 15);
      player.setDynamicProperty(P_DRANK, 0);
      player.setDynamicProperty(P_REACT, 0);
    }
    player.sendMessage(MSG[newLang].saved);
  }).catch(() => {});
}

system.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {
  customCommandRegistry.registerCommand(
    {
      name: "x1miya:lactose",
      description: "View your Lactose Tolerance stats & open difficulty/language settings",
      permissionLevel: CommandPermissionLevel.Any,
      cheatsRequired: false
    },
    (origin) => {
      const player = origin.sourceEntity;
      if (!player || player.typeId !== "minecraft:player") {
        return { status: CustomCommandStatus.Failure, message: MSG[getWorldCfg().lang].playerOnly };
      }
      system.runTimeout(() => showLactoseMenu(player), 4);
      return { status: CustomCommandStatus.Success };
    }
  );
});
