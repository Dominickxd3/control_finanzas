/* Motivo de cada movimiento. Ejecutar en la base ControlFinanzas, despues de 016.
   Solo agrega una columna vacia: no modifica los movimientos. Se puede ejecutar mas de una vez.
   Guarda en que se gasto, sin tocar la descripcion que trae el banco o Yape (a quien se pago). */
SET XACT_ABORT ON;
SET NOCOUNT ON;
GO
IF COL_LENGTH(N'dbo.Transacciones', N'Motivo') IS NULL
    ALTER TABLE dbo.Transacciones ADD Motivo NVARCHAR(100) NULL;
GO
/* Debe decir "Listo" */
SELECT CASE WHEN COL_LENGTH(N'dbo.Transacciones', N'Motivo') IS NOT NULL
            THEN 'Listo' ELSE 'Falta: revise los mensajes de error' END AS Motivo;
GO
