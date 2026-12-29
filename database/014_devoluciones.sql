/* Devoluciones: dinero que le devuelven por algo que usted pago. Ejecutar en la base ControlFinanzas, despues de 011.
   No modifica ningun movimiento ni saldo: solo cambia dos reglas. Se puede ejecutar mas de una vez.
   - Transacciones.Monto: antes debia ser mayor a 0; ahora solo distinto de 0. Una devolucion es un gasto en negativo.
   - Tarjetas.Fondos: puede quedar negativo. El saldo de la billetera es Fondos menos lo gastado, y una devolucion baja lo gastado. */
SET XACT_ABORT ON;
SET NOCOUNT ON;
GO
IF OBJECT_ID(N'dbo.CK_Transacciones_MontoNoCero', N'C') IS NULL
BEGIN
    BEGIN TRANSACTION;
    IF OBJECT_ID(N'dbo.CK_Transacciones_Monto', N'C') IS NOT NULL ALTER TABLE dbo.Transacciones DROP CONSTRAINT CK_Transacciones_Monto;
    ALTER TABLE dbo.Transacciones ADD CONSTRAINT CK_Transacciones_MontoNoCero CHECK (Monto <> 0);
    COMMIT TRANSACTION;
END;
GO
IF OBJECT_ID(N'dbo.CK_Tarjetas_Fondos', N'C') IS NOT NULL
    ALTER TABLE dbo.Tarjetas DROP CONSTRAINT CK_Tarjetas_Fondos;
GO
/* Debe decir "Listo" */
SELECT CASE WHEN OBJECT_ID(N'dbo.CK_Transacciones_MontoNoCero', N'C') IS NOT NULL
             AND OBJECT_ID(N'dbo.CK_Transacciones_Monto', N'C') IS NULL
             AND OBJECT_ID(N'dbo.CK_Tarjetas_Fondos', N'C') IS NULL
            THEN 'Listo' ELSE 'Falta: revise los mensajes de error' END AS Devoluciones;
GO
