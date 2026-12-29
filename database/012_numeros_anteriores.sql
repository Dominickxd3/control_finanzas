/* Numeros que tuvo antes una tarjeta (robo, perdida o renovacion). Ejecutar en la base ControlFinanzas, despues de 011.
   Solo agrega una columna vacia: no modifica las tarjetas ni los gastos. Se puede ejecutar mas de una vez.
   Guarda los ultimos 4 digitos separados por coma ('1111,2222') para reconocer los estados de cuenta antiguos. */
SET XACT_ABORT ON;
SET NOCOUNT ON;
GO
IF COL_LENGTH(N'dbo.Tarjetas', N'NumerosAnteriores') IS NULL
    ALTER TABLE dbo.Tarjetas ADD
        NumerosAnteriores VARCHAR(100) NULL
        CONSTRAINT CK_Tarjetas_NumerosAnteriores CHECK (NumerosAnteriores NOT LIKE '%[^0-9,]%');
GO
/* Debe decir "Listo" */
SELECT CASE WHEN COL_LENGTH(N'dbo.Tarjetas', N'NumerosAnteriores') IS NOT NULL
            THEN 'Listo' ELSE 'Falta: revise los mensajes de error' END AS NumerosAnteriores;
GO
