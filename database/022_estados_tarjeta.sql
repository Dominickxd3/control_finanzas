/* Lo que dicen los estados de cuenta de sus tarjetas de credito. Ejecutar en la base ControlFinanzas, con sa, despues de 021.
   Antes se guardaba solo en el navegador donde se importo. Solo crea dos tablas vacias: no modifica tarjetas ni gastos.
   Se puede ejecutar mas de una vez.
   EstadosTarjeta: un cierre por fila, y se conservan todos. Total es lo que habia que pagar; Utilizada, la linea usada ese dia;
   Descontados, los pagos que ese estado ya resto.
   PagosTarjeta: los pagos que recibio la tarjeta segun esos archivos. */
SET XACT_ABORT ON;
SET NOCOUNT ON;
GO
IF OBJECT_ID(N'dbo.EstadosTarjeta', N'U') IS NULL
    CREATE TABLE dbo.EstadosTarjeta
    (
        Id          INT IDENTITY(1, 1) NOT NULL CONSTRAINT PK_EstadosTarjeta PRIMARY KEY CLUSTERED,
        TarjetaId   INT            NOT NULL CONSTRAINT FK_EstadosTarjeta_Tarjetas REFERENCES dbo.Tarjetas (Id) ON DELETE CASCADE,
        Hasta       CHAR(10)       NOT NULL CONSTRAINT CK_EstadosTarjeta_Hasta CHECK (Hasta LIKE '[2][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
        Total       DECIMAL(18, 2) NULL,
        Utilizada   DECIMAL(18, 2) NULL,
        Descontados NVARCHAR(MAX)  NULL,
        CONSTRAINT UQ_EstadosTarjeta_Cierre UNIQUE (TarjetaId, Hasta)
    );
GO
IF OBJECT_ID(N'dbo.PagosTarjeta', N'U') IS NULL
    CREATE TABLE dbo.PagosTarjeta
    (
        Id        INT IDENTITY(1, 1) NOT NULL CONSTRAINT PK_PagosTarjeta PRIMARY KEY CLUSTERED,
        TarjetaId INT            NOT NULL CONSTRAINT FK_PagosTarjeta_Tarjetas REFERENCES dbo.Tarjetas (Id) ON DELETE CASCADE,
        Fecha     CHAR(10)       NOT NULL CONSTRAINT CK_PagosTarjeta_Fecha CHECK (Fecha LIKE '[2][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
        Monto     DECIMAL(18, 2) NOT NULL CONSTRAINT CK_PagosTarjeta_Monto CHECK (Monto > 0),
        INDEX IX_PagosTarjeta_Tarjeta NONCLUSTERED (TarjetaId, Fecha)
    );
GO
/* Debe decir "Listo" */
SELECT CASE WHEN OBJECT_ID(N'dbo.EstadosTarjeta', N'U') IS NOT NULL AND OBJECT_ID(N'dbo.PagosTarjeta', N'U') IS NOT NULL
            THEN 'Listo' ELSE 'Falta: revise los mensajes de error' END AS EstadosTarjeta;
GO
