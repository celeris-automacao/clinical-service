import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const SUPABASE_URL = (process.env.SUPABASE_URL ?? '').replace(/\/+$/, '');
const ANON_KEY = process.env.SUPABASE_ANON_KEY ?? '';
const PASSWORD = process.env.TEST_ACCOUNTS_PASSWORD ?? 'Teste@12345';

const PLAN_ID = '30000000-0000-0000-0000-000000000001';

const CLINICS = [
  {
    id: 'c56a4180-65aa-42ec-a945-5fd21dec0538',
    name: 'Clinica HealthQuest Central',
    legalName: 'Clinica HealthQuest Central LTDA',
    cnpj: '12345678000199',
    responsibleName: 'Helena Costa',
    responsibleEmail: 'owner.staging@modulaclinic.com',
    phone: '11999999999',
    address: { zipCode: '01311000', street: 'Avenida Paulista', number: '1000', neighborhood: 'Bela Vista', city: 'Sao Paulo', state: 'SP' },
    slug: 'central',
  },
  {
    id: 'd7b2c5e1-3f4a-4c8b-9a6d-2e1f0a9b8c77',
    name: 'Clinica Vida Plena',
    legalName: 'Clinica Vida Plena LTDA',
    cnpj: '98765432000155',
    responsibleName: 'Ricardo Almeida',
    responsibleEmail: 'admin.vidaplena@clinica.test',
    phone: '21988887777',
    address: { zipCode: '20040020', street: 'Rua da Assembleia', number: '50', neighborhood: 'Centro', city: 'Rio de Janeiro', state: 'RJ' },
    slug: 'vidaplena',
  },
];

type Account = {
  key: 'admin' | 'doctor' | 'secretary';
  name: string;
  role: string;
  roleLabel: string;
  professionalType: string;
  specialty: string;
};

const ACCOUNTS: Account[] = [
  { key: 'admin', name: 'Administrador', role: 'admin', roleLabel: 'Administrador', professionalType: 'other', specialty: 'Administracao' },
  { key: 'doctor', name: 'Dr. Medico', role: 'doctor', roleLabel: 'Medico', professionalType: 'doctor', specialty: 'Clinica Geral' },
  { key: 'secretary', name: 'Secretaria', role: 'staff', roleLabel: 'Secretaria', professionalType: 'other', specialty: 'Recepcao' },
];

async function auth(path: string, body: unknown) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/${path}`, {
    method: 'POST',
    headers: { apikey: ANON_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { ok: res.ok, data: (await res.json()) as any };
}

async function ensureUser(email: string, tenantId: string, role: string, name: string): Promise<string> {
  const signUp = await auth('signup', {
    email,
    password: PASSWORD,
    data: { tenant_id: tenantId, role, name },
  });
  if (signUp.ok && signUp.data?.user?.id) return signUp.data.user.id;

  const login = await auth('token?grant_type=password', { email, password: PASSWORD });
  if (login.ok && login.data?.user?.id) return login.data.user.id;

  throw new Error(`Nao foi possivel criar/obter usuario ${email}: ${JSON.stringify(signUp.data)}`);
}

async function main() {
  if (!SUPABASE_URL || !ANON_KEY) throw new Error('SUPABASE_URL e SUPABASE_ANON_KEY sao obrigatorios no .env');

  const db = prisma as any;
  const rows: string[] = [];

  for (const [index, clinic] of CLINICS.entries()) {
    await db.tenant.upsert({
      where: { id: clinic.id },
      update: {},
      create: {
        id: clinic.id,
        name: clinic.name,
        legalName: clinic.legalName,
        cnpj: clinic.cnpj,
        responsibleName: clinic.responsibleName,
        responsibleEmail: clinic.responsibleEmail,
        responsiblePhone: clinic.phone,
        status: 'active',
        activatedAt: new Date(),
        planId: PLAN_ID,
        address: { create: { ...clinic.address, country: 'BR' } },
      },
    });

    for (const [i, account] of ACCOUNTS.entries()) {
      const email = `${account.key}.${clinic.slug}@clinica.test`;
      const userId = await ensureUser(email, clinic.id, account.role, account.name);
      const document = `9000000${index}${i}00`;

      await db.staff.upsert({
        where: { tenantId_userId: { tenantId: clinic.id, userId } },
        update: { status: 'active', role: account.role },
        create: {
          tenantId: clinic.id,
          userId,
          name: `${account.name} ${clinic.name.split(' ').pop()}`,
          document,
          email,
          professionalType: account.professionalType,
          specialty: account.specialty,
          role: account.role,
          roleLabel: account.roleLabel,
          licenseNumber: account.key === 'doctor' ? `CRM-${index + 1}0001` : null,
          status: 'active',
        },
      });
      rows.push(`${clinic.name.padEnd(30)} ${account.key.padEnd(10)} ${email}`);
    }
  }

  console.log(`\nSenha de todos: ${PASSWORD}\n`);
  console.log(rows.join('\n'));
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
