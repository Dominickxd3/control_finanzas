/* Lo que un administrador cambia dentro de una cuenta. Ejecutar en la base ControlFinanzas, con sa, despues de 024.
   Solo amplia las acciones que acepta la tabla Soportes. No modifica ninguna fila. Se puede ejecutar mas de una vez.
   Sin este script el administrador tambien puede registrar: queda anotado que entro, pero no que cambio. */
SET XACT_ABORT ON;
SET NOCOUNT ON;
GO
BEGIN TRANSACTION;
IF OBJECT_ID(N'dbo.CK_Soportes_Accion', N'C') IS NOT NULL
    ALTER TABLE dbo.Soportes DROP CONSTRAINT CK_Soportes_Accion;
ALTER TABLE dbo.Soportes ADD CONSTRAINT CK_Soportes_Accion CHECK (Accion IN
    ('PERMITIO', 'RETIRO', 'ENTRO', 'TELEGRAM', 'AVISOS', 'MOVIMIENTO', 'TARJETAS', 'BOLETAS', 'METAS', 'PLAN', 'CATEGORIA'));
COMMIT;
GO
/* Debe decir "Listo" */
SELECT CASE WHEN EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = N'CK_Soportes_Accion' AND definition LIKE N'%MOVIMIENTO%')
            THEN 'Listo' ELSE 'Falta: revise los mensajes de error' END AS CambiosDelAdministrador;
GO
