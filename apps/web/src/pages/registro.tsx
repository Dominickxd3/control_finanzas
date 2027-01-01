import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";

import { Acceso, Campo, CampoClave } from "@/components/auth/acceso";
import { useAuth } from "@/lib/auth";

/* ============================================================================
   PAGINA: REGISTRO (/registro)
   ----------------------------------------------------------------------------
   Pide la cuenta via POST /api/auth/registro. No inicia sesion: queda
   pendiente hasta que un administrador la acepte.
============================================================================ */

export default function RegistroPage() {
  const { register } = useAuth();
  const navigate = useNavigate();

  const [nombre, setNombre] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const { pendiente } = await register(nombre, email, password);
      navigate("/login", { state: { aviso: pendiente ? "Solicitud recibida. Podrá ingresar cuando el administrador la acepte. Si ya tenía cuenta, ingrese como siempre." : "Cuenta creada. Ya puede ingresar." } });
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo crear la cuenta");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Acceso
      titulo="Crear cuenta"
      intro="Un administrador revisará su solicitud antes de darle acceso."
      error={error}
      cargando={loading}
      boton="Crear cuenta"
      botonCargando="Creando cuenta…"
      onSubmit={handleSubmit}
      pie={{ pregunta: "¿Ya tiene cuenta?", enlace: "Iniciar sesión", a: "/login" }}
    >
      <Campo etiqueta="Nombre" id="nombre" autoComplete="name" required minLength={2}
        value={nombre} onChange={(e) => setNombre(e.target.value)} />
      <Campo etiqueta="Correo" id="email" type="email" autoComplete="email" required
        value={email} onChange={(e) => setEmail(e.target.value)} />
      <CampoClave etiqueta="Contraseña (mínimo 8 caracteres)" id="password" autoComplete="new-password" required minLength={8}
        value={password} onChange={(e) => setPassword(e.target.value)} />
    </Acceso>
  );
}
