/** Codigo del video en un enlace de YouTube (el de compartir, el de la barra, un Short o un directo). null: no es de YouTube */
export function idYoutube(enlace: string): string | null {
  const t = enlace.trim();
  const url = /^https?:\/\//i.test(t) ? t : `https://${t}`;
  if (!URL.canParse(url)) return null;
  const { hostname, pathname, searchParams } = new URL(url);
  const sitio = hostname.replace(/^(?:www|m|music)\./, "");
  const id = sitio === "youtu.be" ? pathname.split("/")[1]
    : sitio === "youtube.com" || sitio === "youtube-nocookie.com" ? (searchParams.get("v") ?? /^\/(?:shorts|embed|live)\/([^/]+)/.exec(pathname)?.[1])
    : null;
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}
