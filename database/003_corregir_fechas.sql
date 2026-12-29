/* Corrige los movimientos guardados con el dia anterior a las 19:00 (medianoche UTC
   vista desde Lima, UTC-5). Se puede ejecutar mas de una vez: solo toca los de las 19:00.
   Haga un respaldo y revise primero lo que cambiara:

   SELECT Id, Fecha, DATEADD(HOUR, 5, Fecha) AS FechaCorregida
   FROM dbo.Transacciones WHERE CAST(Fecha AS TIME(0)) = '19:00:00';
*/
UPDATE dbo.Transacciones
SET Fecha = DATEADD(HOUR, 5, Fecha)
WHERE CAST(Fecha AS TIME(0)) = '19:00:00';
GO
