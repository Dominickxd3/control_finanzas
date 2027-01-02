/* Ayuda del administrador. Ejecutar en la base ControlFinanzas, con sa, despues de 023.
   Agrega SoporteHasta a Usuarios (vacia) y crea la tabla Soportes, vacia. No modifica gastos, tarjetas ni cuentas.
   Se puede ejecutar mas de una vez.
   SoporteHasta: hasta cuando la persona permite que un administrador vea su cuenta, sin poder cambiarla. Vacio = no lo permite.
   Soportes: quien permitio, quien entro, a que cuenta y cuando. La app no borra estas filas. */
SET XACT_ABORT ON;
SET NOCOUNT ON;
GO
IF COL_LENGTH(N'dbo.Usuarios', N'SoporteHasta') IS NULL
    ALTER TABLE dbo.Usuarios ADD SoporteHasta DATETIME2(0) NULL; -- UTC
GO
IF OBJECT_ID(N'dbo.Soportes', N'U') IS NULL
    CREATE TABLE dbo.Soportes
    (
        Id        INT IDENTITY(1, 1) NOT NULL CONSTRAINT PK_Soportes PRIMARY KEY CLUSTERED,
        UsuarioId INT           NOT NULL CONSTRAINT FK_Soportes_Usuarios REFERENCES dbo.Usuarios (Id), -- de quien es la cuenta
        PorId     INT           NOT NULL CONSTRAINT FK_Soportes_Por REFERENCES dbo.Usuarios (Id),      -- quien lo hizo
        Accion    VARCHAR(10)   NOT NULL CONSTRAINT CK_Soportes_Accion CHECK (Accion IN ('PERMITIO', 'RETIRO', 'ENTRO', 'TELEGRAM', 'AVISOS')),
        Fecha     DATETIME2(0)  NOT NULL CONSTRAINT DF_Soportes_Fecha DEFAULT (SYSUTCDATETIME()), -- UTC
        Vence     DATETIME2(0)  NULL,
        CerradaEn DATETIME2(0)  NULL,
        Ip        VARCHAR(45)   NULL,
        Navegador NVARCHAR(300) NULL,
        INDEX IX_Soportes_Usuario NONCLUSTERED (UsuarioId, Fecha DESC)
    );
GO
/* Debe decir "Listo" */
SELECT CASE WHEN OBJECT_ID(N'dbo.Soportes', N'U') IS NOT NULL AND COL_LENGTH(N'dbo.Usuarios', N'SoporteHasta') IS NOT NULL
            THEN 'Listo' ELSE 'Falta: revise los mensajes de error' END AS AyudaDelAdministrador;
GO
