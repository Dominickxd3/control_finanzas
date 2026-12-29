/* Billeteras digitales (Yape, Plin, Bim, Sip...). Ejecutar en la base ControlFinanzas, despues de 007.
   No modifica las tarjetas existentes. Se puede ejecutar mas de una vez.
   Una billetera es una fila de Tarjetas con Tipo = 'B', sin los 4 digitos. Su dinero sale de uno de estos dos lugares:
   - VinculadaId: la tarjeta o cuenta de donde se descuenta. El gasto se registra una sola vez.
   - Fondos: saldo propio. Es todo lo que se le ha puesto; el saldo de hoy es Fondos menos los gastos pagados con ella. */
SET XACT_ABORT ON;
SET NOCOUNT ON;
GO
IF COL_LENGTH(N'dbo.Tarjetas', N'Fondos') IS NULL
    ALTER TABLE dbo.Tarjetas ADD
        Fondos DECIMAL(18, 2) NULL
        CONSTRAINT CK_Tarjetas_Fondos CHECK (Fondos >= 0);
GO
IF COL_LENGTH(N'dbo.Tarjetas', N'VinculadaId') IS NULL
    ALTER TABLE dbo.Tarjetas ADD
        VinculadaId INT NULL
        CONSTRAINT FK_Tarjetas_Vinculada FOREIGN KEY REFERENCES dbo.Tarjetas (Id);
GO
/* Los cambios de reglas van juntos: o se aplican todos o ninguno */
IF OBJECT_ID(N'dbo.CK_Tarjetas_Billetera', N'C') IS NULL
BEGIN
    BEGIN TRANSACTION;
    IF OBJECT_ID(N'dbo.CK_Tarjetas_Tipo', N'C') IS NOT NULL ALTER TABLE dbo.Tarjetas DROP CONSTRAINT CK_Tarjetas_Tipo;
    IF OBJECT_ID(N'dbo.CK_Tarjetas_Ultimos4', N'C') IS NOT NULL ALTER TABLE dbo.Tarjetas DROP CONSTRAINT CK_Tarjetas_Ultimos4;
    ALTER TABLE dbo.Tarjetas ALTER COLUMN Ultimos4 CHAR(4) NULL;
    ALTER TABLE dbo.Tarjetas ADD
        CONSTRAINT CK_Tarjetas_Tipo CHECK (Tipo IN ('C', 'D', 'B')), -- C credito, D debito, B billetera
        CONSTRAINT CK_Tarjetas_Ultimos4 CHECK (Ultimos4 LIKE '[0-9][0-9][0-9][0-9]'),
        CONSTRAINT CK_Tarjetas_Billetera CHECK (
            (Tipo = 'B' AND Ultimos4 IS NULL AND (Fondos IS NULL OR VinculadaId IS NULL))
            OR (Tipo <> 'B' AND Ultimos4 IS NOT NULL AND Fondos IS NULL AND VinculadaId IS NULL));
    COMMIT TRANSACTION;
END;
GO
/* Debe decir "Listo" */
SELECT CASE WHEN OBJECT_ID(N'dbo.CK_Tarjetas_Billetera', N'C') IS NOT NULL
             AND COL_LENGTH(N'dbo.Tarjetas', N'Fondos') IS NOT NULL
             AND COL_LENGTH(N'dbo.Tarjetas', N'VinculadaId') IS NOT NULL
            THEN 'Listo' ELSE 'Falta: revise los mensajes de error' END AS Billeteras;
GO
