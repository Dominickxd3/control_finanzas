/* Avisos por correo. Ejecutar en la base ControlFinanzas. Se puede ejecutar mas de una vez.
   - Usuarios.CorreoAvisos: cada usuario lo activa en Perfil; empieza apagado.
   - AvisosEnviados: recuerda lo enviado para no repetir el mismo aviso. */
IF COL_LENGTH(N'dbo.Usuarios', N'CorreoAvisos') IS NULL
    ALTER TABLE dbo.Usuarios ADD
        CorreoAvisos BIT NOT NULL
        CONSTRAINT DF_Usuarios_CorreoAvisos DEFAULT (0);
GO
IF OBJECT_ID(N'dbo.AvisosEnviados', N'U') IS NULL
    CREATE TABLE dbo.AvisosEnviados
    (
        UsuarioId  INT           NOT NULL,
        AvisoId    NVARCHAR(100) NOT NULL,
        FechaEnvio DATETIME2(0)  NOT NULL CONSTRAINT DF_AvisosEnviados_FechaEnvio DEFAULT (GETDATE()),
        CONSTRAINT PK_AvisosEnviados PRIMARY KEY CLUSTERED (UsuarioId, AvisoId),
        CONSTRAINT FK_AvisosEnviados_Usuarios FOREIGN KEY (UsuarioId) REFERENCES dbo.Usuarios (Id) ON DELETE CASCADE
    );
GO
