import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.route('**/api/vehicle-data/makes', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        makes: [
          { id: 1, name: 'Toyota' },
          { id: 2, name: 'Honda' },
        ],
      }),
    })
  })

  await page.route('**/api/vehicle-data/models*', async (route) => {
    const url = new URL(route.request().url())
    const make = url.searchParams.get('make')
    const models = make === 'Toyota'
      ? [{ name: 'Corolla', yearBegin: 0, yearEnd: 0 }, { name: 'Prado', yearBegin: 0, yearEnd: 0 }]
      : []
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ models }),
    })
  })

  await page.route('**/api/vehicle-data/years*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ years: [2024, 2023, 2022] }),
    })
  })
})

test('taller booking wizard: brand -> model -> year chained selects reach Revisar cita', async ({ page }) => {
  await page.goto('/taller')

  // Step 1: Servicio
  await page.getByRole('button', { name: 'Mantenimiento Toyota Servicio' }).click()
  await page.getByRole('button', { name: 'Continuar' }).click()

  // Step 2: Fecha
  await expect(page.getByText('Selecciona el día')).toBeVisible()
  await page.locator('div.grid.grid-cols-4 button').first().click()
  await page.getByText('9:00 AM').click()
  await page.getByRole('button', { name: 'Continuar' }).click()

  // Step 3: Vehículo
  await expect(page.getByText('Datos de contacto y vehículo')).toBeVisible()
  await page.getByPlaceholder('Ej. Juan Pérez').fill('Juan Test')
  await page.getByPlaceholder('(809) 000-0000').fill('8095551234')

  const modeloInput = page.getByPlaceholder('Selecciona una marca primero')
  await expect(modeloInput).toBeDisabled()
  const añoInputBefore = page.getByPlaceholder('Selecciona marca y modelo primero')
  await expect(añoInputBefore).toBeDisabled()

  const marcaInput = page.getByPlaceholder('Ej. Toyota')
  await marcaInput.click()
  await expect(page.getByRole('button', { name: 'Toyota', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Toyota', exact: true }).click()

  const modeloInputEnabled = page.getByPlaceholder('Ej. Corolla Cross')
  await expect(modeloInputEnabled).toBeEnabled()
  await modeloInputEnabled.click()
  await expect(page.getByRole('button', { name: 'Corolla', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Corolla', exact: true }).click()

  const añoInput = page.getByPlaceholder('Ej. 2022')
  await expect(añoInput).toBeEnabled()
  await añoInput.click()
  await expect(page.getByRole('button', { name: '2024', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '2024', exact: true }).click()

  await page.getByPlaceholder('Ej. A123456').fill('A123456')

  await page.getByRole('button', { name: 'Revisar cita' }).click()

  await expect(page.getByText('Resumen de tu cita')).toBeVisible()
  await expect(page.getByText('Toyota Corolla 2024')).toBeVisible()
})

test('marca combobox rejects unmatched typed text and clears itself on blur', async ({ page }) => {
  await page.goto('/taller')

  await page.getByRole('button', { name: 'Mantenimiento Toyota Servicio' }).click()
  await page.getByRole('button', { name: 'Continuar' }).click()
  await expect(page.getByText('Selecciona el día')).toBeVisible()
  await page.locator('div.grid.grid-cols-4 button').first().click()
  await page.getByText('9:00 AM').click()
  await page.getByRole('button', { name: 'Continuar' }).click()

  await expect(page.getByText('Datos de contacto y vehículo')).toBeVisible()
  await page.getByPlaceholder('Ej. Juan Pérez').fill('Juan Test')
  await page.getByPlaceholder('(809) 000-0000').fill('8095551234')

  const marcaInput = page.getByPlaceholder('Ej. Toyota')
  await marcaInput.click()
  await marcaInput.fill('Toyotaa') // no matching option
  await expect(page.getByText('Sin resultados para "Toyotaa"')).toBeVisible()

  // Blur without picking an option — click elsewhere on the form.
  await page.getByPlaceholder('(809) 000-0000').click()

  // The invalid typed text must not remain as the field's displayed value.
  await expect(marcaInput).toHaveValue('')

  // Modelo must still be disabled: no confirmed marca was ever committed.
  await expect(page.getByPlaceholder('Selecciona una marca primero')).toBeDisabled()

  // "Revisar cita" must stay blocked — the invalid text never reached form state.
  await expect(page.getByRole('button', { name: 'Revisar cita' })).toBeDisabled()
})
