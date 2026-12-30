/* Hora de cada movimiento. Ejecutar en la base ControlFinanzas, despues de 017.
   Solo agrega dos columnas vacias: no modifica los movimientos. Se puede ejecutar mas de una vez.
   Guarda la hora como 'HH:MM' (24 horas) cuando el banco o Yape la dan. La fecha sigue siendo un dia, sin hora. */
SET XACT_ABORT ON;
SET NOCOUNT ON;
GO
IF COL_LENGTH(N'dbo.Transacciones', N'Hora') IS NULL
    ALTER TABLE dbo.Transacciones ADD
        Hora CHAR(5) NULL
        CONSTRAINT CK_Transacciones_Hora CHECK (Hora LIKE '[0-2][0-9]:[0-5][0-9]');
GO
IF COL_LENGTH(N'dbo.MovimientosCorreo', N'Hora') IS NULL
    ALTER TABLE dbo.MovimientosCorreo ADD
        Hora CHAR(5) NULL
        CONSTRAINT CK_MovimientosCorreo_Hora CHECK (Hora LIKE '[0-2][0-9]:[0-5][0-9]');
GO
/* Debe decir "Listo" */
SELECT CASE WHEN COL_LENGTH(N'dbo.Transacciones', N'Hora') IS NOT NULL AND COL_LENGTH(N'dbo.MovimientosCorreo', N'Hora') IS NOT NULL
            THEN 'Listo' ELSE 'Falta: revise los mensajes de error' END AS Hora;
GO
