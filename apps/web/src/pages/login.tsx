import { useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router";
import { toast } from "sonner";

import { BotonGoogle } from "@/components/auth/google";
import { Acceso, Campo, CampoClave } from "@/components/auth/acceso";
import { useAuth } from "@/lib/auth";
import { cerradaPorInactividad } from "@/lib/inactividad";

/* ============================================================================
   PAGINA: LOGIN (/login)
   ----------------------------------------------------------------------------
   Formulario de acceso conectado a POST /api/auth/login (NestJS).
   - En exito: guarda sesion y navega al dashboard.
   - En error: muestra mensaje (validacion NestJS o credenciales invalidas).
============================================================================ */

export default function LoginPage() {
  const { login, loginGoogle } = useAuth();
  const aviso = (useLocation().state as { aviso?: string } | null)?.aviso
    ?? (cerradaPorInactividad() ? "Cerramos su sesión por 5 minutos sin uso. Al ingresar sigue donde se quedó." : undefined);
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviada, setEnviada] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function entrar(ingreso: Promise<void>) {
    setError(null);
    setEnviada(null);
    setLoading(true);
    try {
      await ingreso;
      toast.success("Bienvenido de nuevo");
      navigate("/", { replace: true });
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : "No se pudo iniciar sesión";
      if (mensaje.startsWith("Solicitud enviada")) setEnviada(mensaje); // primera vez con Google
      else setError(mensaje);
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void entrar(login(email, password));
  }

  return (
    <Acceso
      titulo="Iniciar sesión"
      intro="Ingrese para ver sus finanzas."
      error={error}
      aviso={enviada ?? aviso}
      otra={<BotonGoogle onToken={(t) => void entrar(loginGoogle(t))} onError={setError} />}
      cargando={loading}
      boton="Ingresar"
      botonCargando="Ingresando…"
      onSubmit={handleSubmit}
      pie={{ pregunta: "¿No tiene cuenta?", enlace: "Registrarse", a: "/registro" }}
    >
      <Campo etiqueta="Correo" id="email" type="email" autoComplete="email" required
        value={email} onChange={(e) => setEmail(e.target.value)} />
      <CampoClave etiqueta="Contraseña" id="password" autoComplete="current-password" required
        value={password} onChange={(e) => setPassword(e.target.value)} />
    </Acceso>
  );
}
