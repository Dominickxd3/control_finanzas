/* Tarjetas del usuario. Ejecutar una vez en la base ControlFinanzas.
   Solo se guardan los ultimos 4 digitos: nunca el numero completo, CVV ni clave. */
IF OBJECT_ID(N'dbo.Tarjetas', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.Tarjetas
    (
        Id           INT IDENTITY(1,1) NOT NULL,
        UsuarioId    INT           NOT NULL,
        Banco        NVARCHAR(60)  NOT NULL,
        Alias        NVARCHAR(60)  NOT NULL,
        Tipo         CHAR(1)       NOT NULL,   -- C = credito, D = debito
        Ultimos4     CHAR(4)       NOT NULL,
        Moneda       CHAR(3)       NOT NULL,   -- PEN o USD
        LineaCredito DECIMAL(18,2) NULL,
        DiaCorte     TINYINT       NULL,
        DiaPago      TINYINT       NULL,
        CONSTRAINT PK_Tarjetas PRIMARY KEY (Id),
        CONSTRAINT FK_Tarjetas_Usuarios FOREIGN KEY (UsuarioId) REFERENCES dbo.Usuarios (Id),
        CONSTRAINT CK_Tarjetas_Tipo CHECK (Tipo IN ('C','D')),
        CONSTRAINT CK_Tarjetas_Ultimos4 CHECK (Ultimos4 LIKE '[0-9][0-9][0-9][0-9]'),
        CONSTRAINT CK_Tarjetas_Moneda CHECK (Moneda IN ('PEN','USD')),
        CONSTRAINT CK_Tarjetas_Linea CHECK (LineaCredito IS NULL OR LineaCredito >= 0),
        CONSTRAINT CK_Tarjetas_Corte CHECK (DiaCorte IS NULL OR DiaCorte BETWEEN 1 AND 31),
        CONSTRAINT CK_Tarjetas_Pago CHECK (DiaPago IS NULL OR DiaPago BETWEEN 1 AND 31)
    );
    CREATE INDEX IX_Tarjetas_UsuarioId ON dbo.Tarjetas (UsuarioId);
END;
GO
