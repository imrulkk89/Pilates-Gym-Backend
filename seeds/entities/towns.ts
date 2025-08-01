import { State } from '@pronto-pilates/pronto-database';

export default function makeStates(states: State[], countryId: string) {
  const VIC = states.find((state: State) => state.postal === 'VIC');
  const QLD = states.find((state: State) => state.postal === 'QLD');
  const WA = states.find((state: State) => state.postal === 'WA');

  return [
    {
      name: 'Applecross',
      coordinates: null,
      state_id: WA.id,
      country_id: countryId,
    },
    {
      name: 'Cottesloe',
      coordinates: null,
      state_id: WA.id,
      country_id: countryId,
    },
    {
      name: 'Claremont',
      coordinates: null,
      state_id: WA.id,
      country_id: countryId,
    },
    {
      name: 'Mount Lawley',
      coordinates: null,
      state_id: WA.id,
      country_id: countryId,
    },
    {
      name: 'Mount Gravatt',
      coordinates: null,
      state_id: QLD.id,
      country_id: countryId,
    },
    {
      name: 'North Lakes',
      coordinates: null,
      state_id: QLD.id,
      country_id: countryId,
    },
    {
      name: 'Richmond',
      coordinates: null,
      state_id: VIC.id,
      country_id: countryId,
    },
  ];
}
