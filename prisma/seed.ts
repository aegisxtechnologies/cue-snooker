import { PrismaClient } from '../src/generated/client';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding test data...');

  // 1. Create a Club
  const club = await prisma.club.create({
    data: {
      name: 'Star Snooker Club',
      city: 'Rawalpindi',
      waNumber: '+92 300 1234567',
      waSummaryTime: '23:00'
    }
  });

  console.log(`Created club: ${club.name}`);

  // 2. Create Owner User
  const owner = await prisma.user.create({
    data: {
      clubId: club.id,
      name: 'Ahmed Khan',
      phone: '+92 300 1234567',
      role: 'owner'
    }
  });

  console.log(`Created owner: ${owner.name}`);

  // 3. Create 4 Tables
  const defaultRates = {
    '6 Ball': 100,
    '10 Ball': 140,
    'Full Frame': 250,
    'Century': 450
  };

  const tables = [
    { name: 'VIP Table', rates: { '6 Ball': 120, '10 Ball': 160, 'Full Frame': 300, 'Century': 500 } },
    { name: 'Table A', rates: defaultRates },
    { name: 'Table B', rates: defaultRates },
    { name: 'Back Room', rates: { '6 Ball': 80, '10 Ball': 120, 'Full Frame': 200, 'Century': 400 } }
  ];

  for (const t of tables) {
    await prisma.table.create({
      data: {
        clubId: club.id,
        name: t.name,
        rates: t.rates,
        isActive: true
      }
    });
  }

  console.log('Created 4 tables.');
  console.log('Seeding finished.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
