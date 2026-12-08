import test from "node:test";
import assert from "node:assert/strict";
import {
  createScadaState,
  injectThermalFault,
  resetFaults,
  setManualPump,
  setMode,
  stepScada,
  triggerEStop
} from "./scada.js";

test("AUTO mode starts pump at LSL and stops at LSH (hysteresis)", () => {
  const s = createScadaState({ tankLevelPct: 24, wellLevelPct: 80, valveOpeningPct: 0 });
  stepScada(s, 0.5);
  assert.equal(s.pumpRunning, true);

  s.tankLevelPct = 50;
  stepScada(s, 0.5);
  assert.equal(s.pumpRunning, true, "pump should remain ON inside hysteresis band");

  s.tankLevelPct = 80.5;
  stepScada(s, 0.5);
  assert.equal(s.pumpRunning, false, "pump should turn OFF at LSH");
});

test("Dry-well interlock (LSLL) blocks pump operation", () => {
  const s = createScadaState({ tankLevelPct: 10, wellLevelPct: 12 });
  stepScada(s, 0.5);
  assert.equal(s.pumpRunning, false);
  assert.equal(s.pumpBlockedReason, "Poço seco (LSLL)");
});

test("E-STOP and thermal fault block manual start until cleared", () => {
  const s = createScadaState({ tankLevelPct: 50, wellLevelPct: 70 });
  setMode(s, "MANUAL");
  setManualPump(s, true);
  stepScada(s, 0.5);
  assert.equal(s.pumpRunning, true);

  triggerEStop(s, true);
  stepScada(s, 0.5);
  assert.equal(s.pumpRunning, false);
  setManualPump(s, true);
  stepScada(s, 0.5);
  assert.equal(s.pumpRunning, false, "cannot start while E-STOP is active");

  triggerEStop(s, false);
  injectThermalFault(s);
  stepScada(s, 0.5);
  assert.equal(s.pumpRunning, false);

  resetFaults(s);
  setManualPump(s, true);
  stepScada(s, 0.5);
  assert.equal(s.pumpRunning, true, "can start after fault reset");
});

test("invalid time steps are rejected before modifying the state", () => {
  for (const dt of [-1,0,NaN,Infinity]) {
    const s=createScadaState(), before=structuredClone(s);
    assert.throws(()=>stepScada(s,dt),RangeError);
    assert.deepEqual(s,before);
  }
});
