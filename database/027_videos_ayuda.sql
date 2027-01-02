/* Videos de ayuda. Ejecutar en la base ControlFinanzas, con sa. Crea dos tablas vacias y no modifica nada mas. Se puede ejecutar mas de una vez.
   VideosAyuda: los videos de YouTube que publica el administrador. VideosVistos: quien ya los vio. */
SET XACT_ABORT ON;
SET NOCOUNT ON;
GO
IF OBJECT_ID(N'dbo.VideosAyuda', N'U') IS NULL
    CREATE TABLE dbo.VideosAyuda
    (
        Id      INT IDENTITY(1, 1) NOT NULL CONSTRAINT PK_VideosAyuda PRIMARY KEY CLUSTERED,
        Youtube VARCHAR(11)  NOT NULL,
        Titulo  NVARCHAR(80) NOT NULL,
        Fecha   DATETIME2(0) NOT NULL CONSTRAINT DF_VideosAyuda_Fecha DEFAULT (SYSUTCDATETIME()) -- UTC
    );
GO
IF OBJECT_ID(N'dbo.VideosVistos', N'U') IS NULL
    CREATE TABLE dbo.VideosVistos
    (
        VideoId   INT NOT NULL CONSTRAINT FK_VideosVistos_Video REFERENCES dbo.VideosAyuda (Id) ON DELETE CASCADE,
        UsuarioId INT NOT NULL CONSTRAINT FK_VideosVistos_Usuario REFERENCES dbo.Usuarios (Id) ON DELETE CASCADE,
        Fecha     DATETIME2(0) NOT NULL CONSTRAINT DF_VideosVistos_Fecha DEFAULT (SYSUTCDATETIME()), -- UTC
        CONSTRAINT PK_VideosVistos PRIMARY KEY CLUSTERED (VideoId, UsuarioId)
    );
GO
/* Debe decir "Listo" */
SELECT CASE WHEN OBJECT_ID(N'dbo.VideosAyuda', N'U') IS NOT NULL AND OBJECT_ID(N'dbo.VideosVistos', N'U') IS NOT NULL
            THEN 'Listo' ELSE 'Falta: revise los mensajes de error' END AS VideosDeAyuda;
GO
