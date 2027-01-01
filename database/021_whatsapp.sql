/* SQL Server 2014+. Ejecutar después de 020. No modifica Telegram ni movimientos. */
SET XACT_ABORT ON;
SET NOCOUNT ON;
GO
IF OBJECT_ID(N'dbo.WhatsappVinculaciones', N'U') IS NULL
CREATE TABLE dbo.WhatsappVinculaciones (
    Id INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    UsuarioId INT NOT NULL UNIQUE REFERENCES dbo.Usuarios(Id) ON DELETE CASCADE,
    WaId VARCHAR(32) NOT NULL UNIQUE,
    Desde DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);
GO
IF OBJECT_ID(N'dbo.WhatsappCodigos', N'U') IS NULL
CREATE TABLE dbo.WhatsappCodigos (
    UsuarioId INT NOT NULL PRIMARY KEY REFERENCES dbo.Usuarios(Id) ON DELETE CASCADE,
    WaId VARCHAR(32) NOT NULL,
    Hash CHAR(64) NOT NULL UNIQUE,
    Vence DATETIME2 NOT NULL
);
GO
IF OBJECT_ID(N'dbo.WhatsappMensajes', N'U') IS NULL
CREATE TABLE dbo.WhatsappMensajes (
    MensajeId VARCHAR(255) COLLATE Latin1_General_100_BIN2 NOT NULL PRIMARY KEY,
    Recibido DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);
GO
