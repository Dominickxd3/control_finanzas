/* Importaciones y plantillas de boletas. Ejecutar en la base ControlFinanzas, con sa, despues de 024.
   Crea dos tablas vacias. No modifica gastos, tarjetas, boletas ni cuentas. Se puede ejecutar mas de una vez.
   Importaciones: como salio la lectura de cada archivo (banco, cuantos movimientos y que fallo). Nunca guarda el archivo ni sus montos.
   PlantillasBoleta: como se llaman los conceptos en la boleta de una empresa. */
SET XACT_ABORT ON;
SET NOCOUNT ON;
GO
IF OBJECT_ID(N'dbo.Importaciones', N'U') IS NULL
    CREATE TABLE dbo.Importaciones
    (
        Id          INT IDENTITY(1, 1) NOT NULL CONSTRAINT PK_Importaciones PRIMARY KEY CLUSTERED,
        UsuarioId   INT          NOT NULL CONSTRAINT FK_Importaciones_Usuarios REFERENCES dbo.Usuarios (Id) ON DELETE CASCADE,
        Fecha       DATETIME2(0) NOT NULL CONSTRAINT DF_Importaciones_Fecha DEFAULT (SYSUTCDATETIME()), -- UTC
        Tipo        VARCHAR(10)  NOT NULL CONSTRAINT CK_Importaciones_Tipo CHECK (Tipo IN ('ESTADO', 'BOLETA')),
        Formato     VARCHAR(5)   NOT NULL CONSTRAINT CK_Importaciones_Formato CHECK (Formato IN ('PDF', 'EXCEL')),
        Banco       NVARCHAR(40) NULL,
        PlantillaId INT          NULL,
        Motivo      VARCHAR(20)  NULL, -- vacio: se leyo bien
        Leidos      INT          NOT NULL,
        INDEX IX_Importaciones_Fecha NONCLUSTERED (Fecha)
    );
GO
IF OBJECT_ID(N'dbo.PlantillasBoleta', N'U') IS NULL
    CREATE TABLE dbo.PlantillasBoleta
    (
        Id        INT IDENTITY(1, 1) NOT NULL CONSTRAINT PK_PlantillasBoleta PRIMARY KEY CLUSTERED,
        Empresa   NVARCHAR(60)  NOT NULL CONSTRAINT UQ_PlantillasBoleta_Empresa UNIQUE,
        Detecta   NVARCHAR(80)  NOT NULL,
        Conceptos NVARCHAR(MAX) NOT NULL
    );
GO
/* Debe decir "Listo" */
SELECT CASE WHEN OBJECT_ID(N'dbo.Importaciones', N'U') IS NOT NULL AND OBJECT_ID(N'dbo.PlantillasBoleta', N'U') IS NOT NULL
            THEN 'Listo' ELSE 'Falta: revise los mensajes de error' END AS Importaciones;
GO
