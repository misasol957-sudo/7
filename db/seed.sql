-- Seed data (demo)
-- Пароли в реальном Supabase хранятся в auth.users; здесь только демонстрационные профили для локального режима.

insert into profiles (id, email, company_name, balance, reputation, role, is_blocked) values
('11111111-1111-1111-1111-111111111111','admin@demo.dev','Platform Admin',0,0,'admin',false),
('22222222-2222-2222-2222-222222222222','player@demo.dev','Neon Byte Studio',10000,10,'user',false),
('33333333-3333-3333-3333-333333333333','rival1@demo.dev','Pixel Forge',14500,35,'user',false),
('44444444-4444-4444-4444-444444444444','rival2@demo.dev','Code Rockets',8200,18,'user',false);

insert into employees_catalog (id, name, specialty, base_salary, dev_speed, rarity) values
('aaaaaaaa-0000-0000-0000-000000000001','Алина Коваль','Frontend',700,7,'common'),
('aaaaaaaa-0000-0000-0000-000000000002','Илья Романов','Backend',850,8,'common'),
('aaaaaaaa-0000-0000-0000-000000000003','Мария Светлова','Design',600,6,'common'),
('aaaaaaaa-0000-0000-0000-000000000004','Денис Орлов','QA',550,5,'common'),
('aaaaaaaa-0000-0000-0000-000000000005','Никита Белов','Backend',1200,11,'rare'),
('aaaaaaaa-0000-0000-0000-000000000006','София Лис','Frontend',1100,10,'rare'),
('aaaaaaaa-0000-0000-0000-000000000007','Артур Вега','QA',950,9,'rare'),
('aaaaaaaa-0000-0000-0000-000000000008','Кира Нова','Design',1400,12,'epic');

insert into contracts (id, title, difficulty, reward, required_points, deadline_sec) values
('cccccccc-0000-0000-0000-000000000001','Лендинг для кофейни',1,1800,120,90),
('cccccccc-0000-0000-0000-000000000002','CRM для доставки',2,3200,220,110),
('cccccccc-0000-0000-0000-000000000003','Мобильный банк MVP',3,5200,360,130),
('cccccccc-0000-0000-0000-000000000004','Маркетплейс MVP',4,8000,520,150),
('cccccccc-0000-0000-0000-000000000005','AI-платформа аналитики',5,13000,800,180);

insert into company_staff (user_id, employee_id, level, stress, status) values
('22222222-2222-2222-2222-222222222222','aaaaaaaa-0000-0000-0000-000000000001',1,10,'working'),
('22222222-2222-2222-2222-222222222222','aaaaaaaa-0000-0000-0000-000000000004',1,5,'working'),
('33333333-3333-3333-3333-333333333333','aaaaaaaa-0000-0000-0000-000000000002',2,20,'working');

insert into transactions (user_id, amount, type, description) values
('22222222-2222-2222-2222-222222222222',10000,'income','Стартовый капитал'),
('33333333-3333-3333-3333-333333333333',14500,'income','Стартовый капитал'),
('44444444-4444-4444-4444-444444444444',8200,'income','Стартовый капитал');
