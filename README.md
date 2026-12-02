# automacao-scada

Supervisório SCADA/IHM interativo no navegador para comando e proteção de uma estação de bombeamento d'água entre reservatório inferior (poço) e superior (tanque).

[Abrir o supervisório SCADA interativo](https://codetrius.github.io/automacao-scada/)

## Recursos

- **Sinótico P&ID animado (`index.html` + `scada.js`):** níveis de poço (`LIT-102`) e tanque (`LIT-101`), bomba centrífuga `P-101`, válvula de consumo `V-101`, vazão (`FIT-101`) e pressão (`PIT-101`).
- **Modos de operação:** **AUTO** (histerese `LSL 25%` → `LSH 80%`) e **MANUAL**.
- **Intertravamentos:** proteção contra marcha a seco (`LSLL`), transbordo (`LSHH`), falha térmica do motor e parada de emergência (`E-STOP`).
- **Tendências e alarmes:** gráfico em tempo real e registro cronológico com severidade e reconhecimento (*Reset / Ack*).

## Testes

Com Node.js instalado:

~~~sh
node --test test_scada.mjs
~~~

## Estudo visual anterior

- [Capturas do estudo original de acionamento da bomba](Liga-desliga%20Bomba%20Dagua/readme.md)
