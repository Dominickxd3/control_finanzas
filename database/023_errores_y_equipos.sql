/* Errores que tuvo cada persona y el equipo desde donde ingresa. Ejecutar en la base ControlFinanzas, con sa, despues de 022.
   Crea la tabla Errores, vacia, y agrega la columna Equipo a Accesos. No modifica gastos, tarjetas ni cuentas.
   Se puede ejecutar mas de una vez.
   Errores: que fallo, en que pantalla y cuando. Sin montos ni movimientos; la app borra lo de mas de 90 dias.
   Equipo: un numero al azar que guarda cada navegador, para no contar dos veces el mismo. */
SET XACT_ABORT ON;
SET NOCOUNT ON;
GO
IF COL_LENGTH(N'dbo.Accesos', N'Equipo') IS NULL
    ALTER TABLE dbo.Accesos ADD Equipo VARCHAR(64) NULL;
GO
IF OBJECT_ID(N'dbo.Errores', N'U') IS NULL
    CREATE TABLE dbo.Errores
    (
        Id        INT IDENTITY(1, 1) NOT NULL CONSTRAINT PK_Errores PRIMARY KEY CLUSTERED,
        UsuarioId INT           NOT NULL CONSTRAINT FK_Errores_Usuarios REFERENCES dbo.Usuarios (Id) ON DELETE CASCADE,
        Fecha     DATETIME2(0)  NOT NULL CONSTRAINT DF_Errores_Fecha DEFAULT (SYSUTCDATETIME()), -- UTC
        Codigo    SMALLINT      NULL, -- el de la API; vacio si fallo la pantalla
        Lugar     VARCHAR(120)  NOT NULL,
        Mensaje   NVARCHAR(300) NOT NULL,
        Navegador NVARCHAR(300) NULL,
        INDEX IX_Errores_Usuario NONCLUSTERED (UsuarioId, Fecha DESC)
    );
GO
/* Debe decir "Listo" */
SELECT CASE WHEN OBJECT_ID(N'dbo.Errores', N'U') IS NOT NULL AND COL_LENGTH(N'dbo.Accesos', N'Equipo') IS NOT NULL
            THEN 'Listo' ELSE 'Falta: revise los mensajes de error' END AS ErroresYEquipos;
GO
