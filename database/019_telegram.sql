/* Telegram de cada usuario. Ejecutar en la base ControlFinanzas, despues de 018.
   Solo crea una tabla vacia: no modifica sus movimientos. Se puede ejecutar mas de una vez.
   Dice que chat de Telegram es de que usuario. No guarda mensajes ni la llave del bot. */
SET XACT_ABORT ON;
SET NOCOUNT ON;
GO
IF OBJECT_ID(N'dbo.TelegramChats', N'U') IS NULL
    CREATE TABLE dbo.TelegramChats
    (
        UsuarioId INT       NOT NULL CONSTRAINT PK_TelegramChats PRIMARY KEY CLUSTERED,
        ChatId    BIGINT    NOT NULL CONSTRAINT UQ_TelegramChats_Chat UNIQUE,
        Desde     DATETIME2 NOT NULL CONSTRAINT DF_TelegramChats_Desde DEFAULT SYSDATETIME(),
        CONSTRAINT FK_TelegramChats_Usuarios FOREIGN KEY (UsuarioId) REFERENCES dbo.Usuarios (Id) ON DELETE CASCADE
    );
GO
/* Debe decir "Listo" */
SELECT CASE WHEN OBJECT_ID(N'dbo.TelegramChats', N'U') IS NOT NULL
            THEN 'Listo' ELSE 'Falta: revise los mensajes de error' END AS Telegram;
GO
