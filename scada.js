export const DEFAULT_CONFIG = {
  lsl: 25,
  lsh: 80,
  lsllWell: 15,
  lshhTank: 90,
  pumpMaxFlowLpm: 120,
  maxDemandLpm: 90,
  wellInflowLpm: 65,
  tankCapacityL: 2000,
  wellCapacityL: 1800
};

export function createScadaState(overrides = {}) {
  const config = { ...DEFAULT_CONFIG, ...(overrides.config || {}) };
  return {
    timeS: 0,
    mode: "AUTO", // "AUTO" | "MANUAL"
    manualCommand: false,
    pumpRunning: false,
    pumpBlockedReason: null,
    eStop: false,
    thermalFault: false,
    tankLevelPct: 45,
    wellLevelPct: 68,
    valveOpeningPct: 35,
    wellInflowLpm: config.wellInflowLpm,
    flowLpm: 0,
    pressureBar: 0.4,
    alarms: [],
    activeAlarmCodes: {},
    history: [],
    config,
    ...overrides,
    config
  };
}

function pushAlarm(state, code, severity, message) {
  const entry = {
    id: `${state.timeS.toFixed(1)}-${code}-${state.alarms.length}`,
    timeS: Number(state.timeS.toFixed(1)),
    code,
    severity,
    message,
    acked: false
  };
  state.alarms.unshift(entry);
  if (state.alarms.length > 60) state.alarms.length = 60;
}

function setAlarmActive(state, code, isActive, severity, message) {
  const wasActive = Boolean(state.activeAlarmCodes[code]);
  if (isActive && !wasActive) {
    state.activeAlarmCodes[code] = true;
    pushAlarm(state, code, severity, message);
  } else if (!isActive && wasActive) {
    delete state.activeAlarmCodes[code];
    pushAlarm(state, `${code}_NORM`, "INFO", `Normalizado: ${message}`);
  }
}

export function setMode(state, mode) {
  if (mode !== "AUTO" && mode !== "MANUAL") {
    throw new Error(`Modo inválido: ${mode}`);
  }
  if (state.mode !== mode) {
    state.mode = mode;
    if (mode === "MANUAL") {
      state.manualCommand = state.pumpRunning;
    }
    pushAlarm(state, "MODE", "INFO", `Modo alterado para ${mode}`);
  }
  return state;
}

export function setManualPump(state, start) {
  state.manualCommand = Boolean(start);
  return state;
}

export function triggerEStop(state, active) {
  state.eStop = Boolean(active);
  if (state.eStop) {
    state.pumpRunning = false;
    state.manualCommand = false;
  }
  setAlarmActive(state, "ESTOP", state.eStop, "CRÍTICO", "Parada de emergência (E-STOP) acionada");
  return state;
}

export function injectThermalFault(state) {
  state.thermalFault = true;
  state.pumpRunning = false;
  state.manualCommand = false;
  setAlarmActive(state, "THERMAL", true, "CRÍTICO", "Falha térmica no motor da bomba P-101");
  return state;
}

export function resetFaults(state) {
  if (state.eStop) {
    pushAlarm(state, "RESET_DENIED", "ALERTA", "Libere o E-STOP antes de resetar falhas");
    return state;
  }
  state.thermalFault = false;
  setAlarmActive(state, "THERMAL", false, "CRÍTICO", "Falha térmica no motor da bomba P-101");
  state.alarms.forEach((a) => {
    a.acked = true;
  });
  pushAlarm(state, "RESET", "INFO", "Falhas resetadas e alarmes reconhecidos");
  return state;
}

export function stepScada(state, dtSeconds = 0.5) {
  if (!Number.isFinite(dtSeconds) || dtSeconds <= 0) {
    throw new RangeError("O passo de simulação deve ser finito e positivo.");
  }
  const cfg = state.config;
  state.timeS += dtSeconds;

  const dryWell = state.wellLevelPct <= cfg.lsllWell;
  const highHighTank = state.tankLevelPct >= cfg.lshhTank;

  setAlarmActive(state, "LSLL_WELL", dryWell, "CRÍTICO", `Nível crítico no poço (<= ${cfg.lsllWell}%) — proteção marcha a seco`);
  setAlarmActive(state, "LSHH_TANK", highHighTank, "CRÍTICO", `Nível muito alto no tanque (>= ${cfg.lshhTank}%) — risco de transbordo`);
  setAlarmActive(state, "LSL_TANK", state.tankLevelPct <= cfg.lsl, "ALERTA", `Nível baixo no tanque (<= ${cfg.lsl}%)`);

  let blockReason = null;
  if (state.eStop) blockReason = "E-STOP ativo";
  else if (state.thermalFault) blockReason = "Falha térmica";
  else if (dryWell) blockReason = "Poço seco (LSLL)";
  else if (highHighTank) blockReason = "Transbordo tanque (LSHH)";

  state.pumpBlockedReason = blockReason;

  if (blockReason) {
    state.pumpRunning = false;
    if (state.mode === "MANUAL") state.manualCommand = false;
  } else if (state.mode === "AUTO") {
    if (!state.pumpRunning && state.tankLevelPct <= cfg.lsl) {
      state.pumpRunning = true;
      pushAlarm(state, "PUMP_AUTO_ON", "INFO", "Bomba P-101 ligada automaticamente (nível <= LSL)");
    } else if (state.pumpRunning && state.tankLevelPct >= cfg.lsh) {
      state.pumpRunning = false;
      pushAlarm(state, "PUMP_AUTO_OFF", "INFO", "Bomba P-101 desligada automaticamente (nível >= LSH)");
    }
  } else {
    state.pumpRunning = Boolean(state.manualCommand);
  }

  const pumpFlowLpm = state.pumpRunning ? cfg.pumpMaxFlowLpm : 0;
  const demandFlowLpm = (state.valveOpeningPct / 100) * cfg.maxDemandLpm;

  const dtMin = dtSeconds / 60;
  const tankDeltaL = (pumpFlowLpm - demandFlowLpm) * dtMin;
  const wellDeltaL = (state.wellInflowLpm - pumpFlowLpm) * dtMin;

  state.tankLevelPct = Math.max(0, Math.min(100, state.tankLevelPct + (tankDeltaL / cfg.tankCapacityL) * 100));
  state.wellLevelPct = Math.max(0, Math.min(100, state.wellLevelPct + (wellDeltaL / cfg.wellCapacityL) * 100));
  state.flowLpm = Number(pumpFlowLpm.toFixed(1));
  state.pressureBar = state.pumpRunning
    ? Number((2.4 + (state.tankLevelPct / 100) * 0.9).toFixed(2))
    : Number((0.2 + (state.tankLevelPct / 100) * 0.4).toFixed(2));

  state.history.push({
    t: Number(state.timeS.toFixed(1)),
    tank: Number(state.tankLevelPct.toFixed(1)),
    well: Number(state.wellLevelPct.toFixed(1)),
    flow: state.flowLpm
  });
  if (state.history.length > 120) state.history.shift();

  return state;
}
