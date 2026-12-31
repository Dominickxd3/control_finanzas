/* Historial de una tarjeta que el banco cambio por otra. Ejecutar en la base ControlFinanzas, despues de 019.
   Solo crea una tabla vacia: no modifica sus tarjetas ni sus gastos. Se puede ejecutar mas de una vez.
   Cada fila es como era la tarjeta antes del cambio y hasta que dia la tuvo. */
SET XACT_ABORT ON;
SET NOCOUNT ON;
GO
IF OBJECT_ID(N'dbo.TarjetaCambios', N'U') IS NULL
    CREATE TABLE dbo.TarjetaCambios
    (
        Id           INT IDENTITY(1, 1) NOT NULL CONSTRAINT PK_TarjetaCambios PRIMARY KEY CLUSTERED,
        TarjetaId    INT            NOT NULL CONSTRAINT FK_TarjetaCambios_Tarjetas REFERENCES dbo.Tarjetas (Id) ON DELETE CASCADE,
        Alias        NVARCHAR(60)   NOT NULL,
        Ultimos4     CHAR(4)        NOT NULL,
        Marca        VARCHAR(10)    NULL,
        LineaCredito DECIMAL(18, 2) NULL,
        DiaCorte     TINYINT        NULL,
        DiaPago      TINYINT        NULL,
        Hasta        DATE           NOT NULL,
        INDEX IX_TarjetaCambios_Tarjeta NONCLUSTERED (TarjetaId, Id)
    );
GO
/* Debe decir "Listo" */
SELECT CASE WHEN OBJECT_ID(N'dbo.TarjetaCambios', N'U') IS NOT NULL
            THEN 'Listo' ELSE 'Falta: revise los mensajes de error' END AS CambiosTarjeta;
GO
