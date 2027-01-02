import { describe, expect, it } from "vitest";
import { videoSchema, idYoutube } from "./index.js";

describe("enlaces de YouTube", () => {
  it("reconoce las formas de compartir y nada que no sea de YouTube", () => {
    for (const e of ["https://youtu.be/abcDEF12_-3?si=x", "https://www.youtube.com/watch?v=abcDEF12_-3&t=5", "m.youtube.com/watch?v=abcDEF12_-3", "https://youtube.com/shorts/abcDEF12_-3", "https://www.youtube.com/live/abcDEF12_-3"]) expect(idYoutube(e), e).toBe("abcDEF12_-3");
    for (const e of ["", "hola", "https://vimeo.com/123", "https://youtube.com.malo.test/watch?v=abcDEF12_-3", "https://youtu.be/corto", "https://www.youtube.com/@canal"]) expect(idYoutube(e), e).toBeNull();
    expect(videoSchema.parse({ Titulo: " Cómo usar la app ", Enlace: "https://youtu.be/abcDEF12_-3" })).toEqual({ Titulo: "Cómo usar la app", Enlace: "abcDEF12_-3" });
    expect(videoSchema.safeParse({ Titulo: "Ayuda", Enlace: "https://vimeo.com/1" }).success).toBe(false);
  });
});
