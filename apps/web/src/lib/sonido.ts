/* Campanilla de dos notas hecha con Web Audio: sin archivos ni descargas. */
let audio: AudioContext | undefined;

function tocar(ctx: AudioContext) {
  [[880, 0], [1318.5, 0.13]].forEach(([frecuencia, espera]) => {
    const inicio = ctx.currentTime + espera;
    const nota = ctx.createOscillator();
    const volumen = ctx.createGain();
    nota.type = "sine";
    nota.frequency.value = frecuencia;
    volumen.gain.setValueAtTime(0.0001, inicio);
    volumen.gain.exponentialRampToValueAtTime(0.2, inicio + 0.015);
    volumen.gain.exponentialRampToValueAtTime(0.0001, inicio + 0.45);
    nota.connect(volumen).connect(ctx.destination);
    nota.start(inicio);
    nota.stop(inicio + 0.5);
  });
}

let esperando = false;

/**
 * Suena ahora o, si el navegador aun no lo permite (pide un clic o una tecla antes),
 * en cuanto el usuario toque la pagina. `permitido` se consulta justo antes de sonar.
 */
export function sonar(permitido: () => boolean = () => true): void {
  if (typeof AudioContext === "undefined" || esperando) return;
  const ctx = (audio ??= new AudioContext());
  if (ctx.state === "running") {
    if (permitido()) tocar(ctx);
    return;
  }
  esperando = true;
  const espera = new AbortController();
  const intentar = () =>
    void ctx.resume().then(() => {
      if (espera.signal.aborted || ctx.state !== "running") return;
      espera.abort();
      esperando = false;
      if (permitido()) tocar(ctx);
    }).catch(() => {});
  for (const evento of ["pointerup", "keydown"]) window.addEventListener(evento, intentar, { signal: espera.signal });
  intentar();
}
