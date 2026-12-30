WorkerScript.onMessage = function (m) { let sum = 0; for (let i = 0; i < m.n; i++) sum += i; WorkerScript.sendMessage({ sum: sum, kind: typeof Qt }) }
