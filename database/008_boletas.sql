/* Historial de boletas de pago, una por mes. Ejecutar en la base ControlFinanzas. Se puede ejecutar mas de una vez.
   Solo guarda el mes, los ingresos y los descuentos (JSON); el PDF nunca se guarda. */
IF OBJECT_ID(N'dbo.Boletas', N'U') IS NULL
    CREATE TABLE dbo.Boletas
    (
        UsuarioId  INT            NOT NULL,
        Mes        CHAR(7)        NOT NULL,   -- AAAA-MM
        Ingresos   DECIMAL(12, 2) NOT NULL,
        Descuentos NVARCHAR(2000) NOT NULL,   -- [{"Nombre":"AFP","Monto":221}]
        CONSTRAINT PK_Boletas PRIMARY KEY CLUSTERED (UsuarioId, Mes),
        CONSTRAINT FK_Boletas_Usuarios FOREIGN KEY (UsuarioId) REFERENCES dbo.Usuarios (Id) ON DELETE CASCADE,
        CONSTRAINT CK_Boletas_Mes CHECK (Mes LIKE '20[0-9][0-9]-[01][0-9]'),
        CONSTRAINT CK_Boletas_Ingresos CHECK (Ingresos > 0)
    );
GO
