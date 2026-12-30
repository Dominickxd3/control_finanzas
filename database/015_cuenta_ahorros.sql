/* Cuenta de ahorros de cada tarjeta de debito. Ejecutar en la base ControlFinanzas, despues de 012.
   Solo agrega una columna vacia: no modifica las tarjetas ni los gastos. Se puede ejecutar mas de una vez.
   Guarda los ultimos 3 o 4 digitos de la cuenta, separados por coma si cambio de cuenta ('111,222').
   El banco identifica asi la cuenta en sus avisos: no es el numero de la tarjeta. */
SET XACT_ABORT ON;
SET NOCOUNT ON;
GO
IF COL_LENGTH(N'dbo.Tarjetas', N'Cuentas') IS NULL
    ALTER TABLE dbo.Tarjetas ADD
        Cuentas VARCHAR(100) NULL
        CONSTRAINT CK_Tarjetas_Cuentas CHECK (Cuentas NOT LIKE '%[^0-9,]%');
GO
/* Debe decir "Listo" */
SELECT CASE WHEN COL_LENGTH(N'dbo.Tarjetas', N'Cuentas') IS NOT NULL
            THEN 'Listo' ELSE 'Falta: revise los mensajes de error' END AS CuentaDeAhorros;
GO
