/* Ayuda del administrador. Ejecutar en la base ControlFinanzas, con sa, despues de 023.
   Solo crea la tabla Soportes, vacia. No modifica gastos, tarjetas ni cuentas. Se puede ejecutar mas de una vez.
   Soportes: que administrador entro a mirar que cuenta y cuando. Lo ve el administrador en Control de accesos. La app no borra estas filas. */
SET XACT_ABORT ON;
SET NOCOUNT ON;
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
SELECT CASE WHEN OBJECT_ID(N'dbo.Soportes', N'U') IS NOT NULL
            THEN 'Listo' ELSE 'Falta: revise los mensajes de error' END AS AyudaDelAdministrador;
GO
