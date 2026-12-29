/* Marca de la tarjeta (opcional). Ejecutar en la base ControlFinanzas, despues de 002.
   No modifica las tarjetas existentes. Se puede ejecutar mas de una vez. */
IF COL_LENGTH(N'dbo.Tarjetas', N'Marca') IS NULL
    ALTER TABLE dbo.Tarjetas ADD
        Marca VARCHAR(10) NULL
        CONSTRAINT CK_Tarjetas_Marca CHECK (Marca IN ('VISA', 'MASTERCARD', 'AMEX'));
GO

/* Para las tarjetas ya registradas, revise el Id y ajuste la marca:
   SELECT Id, UsuarioId, Banco, Alias, Ultimos4, Marca FROM dbo.Tarjetas;
   UPDATE dbo.Tarjetas SET Marca = 'VISA' WHERE Id = 0;
*/
