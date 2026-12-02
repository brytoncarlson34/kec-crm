/* Starter price book and brands. Prices are starting points: edit them in More > Price book. No customer data here. */
window.SEED = {
  brands() {
    return [
      { id: 'B-bees', trade: 'hvac', name: "Bee's Service and AC", area: 'Bakersfield and Kern County', phone: '(661) 747-3899', email: '', color: '#B86E00', partner: true, prefix: 'BS', pay: 'Cash, card, Zelle or Apple Pay. No checks.' },
      { id: 'B-knockout', trade: 'plumbing', name: 'Knockout Plumbing', area: 'Kern County', phone: '', email: '', color: '#1f5f8b', partner: false, prefix: 'KN', pay: 'Cash, card, Zelle or Venmo.' }
    ];
  },
  pricebook() {
    let n = 0; const id = () => 'PB-' + (++n);
    const H = 'hvac', P = 'plumbing';
    return [
      { id: id(), trade: H, name: 'No-heat diagnostic', desc: 'Find the problem and give you options.', amt: 129, amt2: 169, star: true, kind: 'diagnostic' },
      { id: id(), trade: H, name: 'Heater check', desc: 'Safety check, clean and test.', amt: 99, amt2: 129, star: true, kind: 'charge' },
      { id: id(), trade: H, name: 'Capacitor replacement', desc: '[size] capacitor, installed and tested.', amt: 250, star: true },
      { id: id(), trade: H, name: 'Contactor replacement', desc: 'New contactor, installed and tested.', amt: 225 },
      { id: id(), trade: H, name: 'Refrigerant recharge', desc: '[pounds] lb of refrigerant, leak check included.', amt: 300 },
      { id: id(), trade: H, name: 'Tune-up', desc: 'Heating or cooling tune-up and safety check.', amt: 129, star: true },
      { id: id(), trade: H, name: 'Pressure switch', desc: 'Only if it tests bad.', amt: 274 },
      { id: id(), trade: H, name: 'Cooling fan motor', desc: 'Only if it tests bad.', amt: 130 },
      { id: id(), trade: H, name: 'Repair only (inducer motor plus drain rebuild)', desc: 'New inducer assembly and full drain rebuild.', amt: 1800, deposit: 800, set: 'Furnace: repair or replace', tier: 'Good', star: true },
      { id: id(), trade: H, name: 'New Goodman furnace only, keeps the current AC', desc: 'New Goodman furnace only. Keeps the current AC.', amt: 8100, set: 'Furnace: repair or replace', tier: 'Better' },
      { id: id(), trade: H, name: 'New furnace and AC, whole system, permit and 90-day labor warranty included', desc: 'Whole system with permit and 90-day labor warranty.', amt: 18700, set: 'Furnace: repair or replace', tier: 'Best' },
      { id: id(), trade: H, name: 'AC repair', desc: '[part] replaced, system tested.', amt: 450, set: 'AC: repair or replace', tier: 'Good' },
      { id: id(), trade: H, name: 'New [tons]-ton AC condenser', desc: 'Condenser swap, matched to your coil.', amt: 6900, set: 'AC: repair or replace', tier: 'Better' },
      { id: id(), trade: H, name: 'New [tons]-ton heat pump system', desc: 'Whole system with permit.', amt: 16500, set: 'AC: repair or replace', tier: 'Best' },
      { id: id(), trade: P, name: 'Whole-home plumbing inspection', desc: 'Every fixture, line and the water heater checked.', amt: 185, star: true, kind: 'diagnostic' },
      { id: id(), trade: P, name: 'Drain clearing', desc: '[drain] cleared and flow tested.', amt: 175, star: true },
      { id: id(), trade: P, name: 'Water heater flush', desc: 'Flush, anode check and test.', amt: 150 },
      { id: id(), trade: P, name: 'Repair the leak', desc: '[location] repaired.', amt: 350, set: 'Water heater', tier: 'Good' },
      { id: id(), trade: P, name: 'New 40-gal gas water heater', desc: 'Installed with permit, haul away the old one.', amt: 1850, set: 'Water heater', tier: 'Better' },
      { id: id(), trade: P, name: 'New tankless water heater', desc: 'Installed with permit.', amt: 4200, set: 'Water heater', tier: 'Best' }
    ];
  }
};
