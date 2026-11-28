# Final fix wave - porta fixa por AVD

Status: DONE. Full `cd server && npm test`: 53 tests, 53 pass, 0 fail. `npm run build` at root OK.

Findings
1. assign() rollback: works on a null-proto copy `next`, save(next), then `map = next`. Test uses a file path whose parent is a regular file (mkdir throws); assign throws, get() undefined, all() {}, retry throws again.
2. Prototype keys: map is Object.create(null) (also on load). Test: get("constructor"/"__proto__") undefined, assign returns number, survives reload.
3. Load validation: each value must be an even integer in 1024-65534, no duplicates; errors include file path, file left intact. BOM stripped before JSON.parse. Tests: string, odd, low, high, non-integer, duplicate, BOM-valid.
5. Recycled-port test: start()'s own avdSerials() already evicts the dead serial in every sequential arrangement, so `nameCache.delete(serial)` is defense-in-depth. Only a race makes it matter: a manager poll caching emulator-5554->AVD-A while start awaits -list-avds (after avdSerials). Test now reproduces that race via a state.onListAvds hook. Mutation check: with the delete line commented out the test FAILS ("porta reciclada ... (corrida com o poll)", 13 pass / 1 fail); line restored, all pass.
6. busyPorts: store.assign(name, liveAvds?, busyPorts?) skips busy ports and does not save them; only for NEW assignment. emulators.js start uses new livePorts() (adb devices, all emulator-N serials, named or not). Tests: store (busy skipped/not saved, stored port unaffected) and emulators ("start de AVD novo pula porta ja viva" -> 5556).
7. emulators.test.js: afterEach rmSync of tmpDir. (emulatorPorts.test.js already had afterEach rmSync.)
8. server/package.json engines node >=22.3.
9. readPortConfig resolves PF_EMU_PORTS_FILE with path.resolve; env-custom test compares with resolve("/x/p.json"); added relative-path test.
10. README: 16-emulator note + PORT_MAX hint + Node >=22.3 for server tests, in "Portas dos emuladores".

RED: emulatorPorts.test.js before impl failed on BOM ("JSON invalido ... Unexpected token"), busyPorts (5554 !== 5558) and others. The emulators.test.js busy-port test was written together with the impl (no separate RED run); its store-level counterpart was RED.

Concerns: none blocking. Corrupt ports file blocking boot left as ruled.
