-- Sleutel uitlenen bij een losse boeking. Heeft de band die los boekt geen sleutel, dan
-- wijst het systeem een niet uitgegeven sleutel toe en mailt de sleutelbeheerder welke hij
-- moet uitgeven. loan_booking_id = de boeking waarvoor de sleutel is uitgeleend; leeg bij
-- een gewone uitgifte. Zodra de sleutel terug is, zet het beheer hem in de tab Sleutels
-- weer op "niet uitgegeven" (dan wordt deze kolom ook leeggemaakt).

ALTER TABLE keys
  ADD COLUMN IF NOT EXISTS loan_booking_id UUID REFERENCES bookings(id) ON DELETE SET NULL;
