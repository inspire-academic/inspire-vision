-- ============================================
-- INSPIRE MENTORSHIP — v24: Vocation & Life Pathways, draft career profiles
-- Run this in Supabase SQL Editor (after v19). DRAFT -- review first.
-- Project: Inspire Ecosystem (ygtsrdwoikqnrbexjrtl)
-- ============================================
-- v19 seeded all 21 career families but only 3 profiles, so most of
-- Explore showed "No career profiles in this family yet." This file adds
-- 39 more so every family has two.
--
-- 2026-11-30: entry routes for 15 profiles corrected after a check
-- against the National Careers Service and regulators (police PCEP,
-- retired journalism/digital-marketing standards, Teach First, Level 7
-- planner, etc.) -- sources in docs/mentorship/career-routes-review-2026-11-30.md.
-- Re-running this file updates the live rows (ON CONFLICT DO UPDATE).
--
-- Drafted 2026-11-29 by Claude for Eric to review before running. What
-- a reviewer should check:
--   * Entry routes and qualification names reflect England/UK routes as
--     understood at drafting time (T Levels, apprenticeship levels, SQE,
--     QTS, HCPC/NMC/ARB registration, etc.). Routes change -- e.g. police
--     entry routes and teacher degree apprenticeships changed recently --
--     so verify against the National Careers Service / professional body
--     before treating any of it as advice.
--   * Tone: written to a 14-18 year old, developmental not deterministic
--     ("people who thrive here often...", never "you should...").
--
-- Deliberately NOT included: salary figures, demand numbers or
-- automation scores. labour_market stays '{}' and is_placeholder_data
-- stays true (column default), so the page keeps showing its
-- "Illustrative example" badge and "No labour-market data recorded yet."
-- Viability notes are qualitative only. Same rule as v19's header: don't
-- present this seed set as a labour-market dataset.
--
-- Idempotent: ON CONFLICT (slug) DO UPDATE, so you can edit text below
-- and re-run to apply corrections. It never touches the 3 v19 profiles
-- (different slugs) and never touches mentees' reactions.
-- ============================================

INSERT INTO mentorship.vocation_career_profiles
  (family_id, slug, title, summary, day_in_life, entry_routes, typical_subjects, love_notes, ability_notes, service_notes, viability_notes, labour_market_source)
SELECT f.id, v.slug, v.title, v.summary, v.day_in_life, v.entry_routes::jsonb, v.typical_subjects::jsonb, v.love_notes, v.ability_notes, v.service_notes, v.viability_notes,
       'Draft profile (2026-11-29) -- no labour-market figures yet'
FROM (VALUES

  -- ---------- Engineering & Advanced Manufacturing (+1, v19 has Electrical Engineer) ----------
  ('engineering-advanced-manufacturing', 'engineering-maintenance-technician', 'Engineering Maintenance Technician',
   'Keeps production lines, plant and machinery running -- preventing breakdowns and fixing them fast when they happen.',
   'Starting a shift with planned checks on machines, then being called to a fault on the line, tracing it through mechanical, electrical and control systems, and getting production moving again.',
   '[{"route":"apprenticeship","detail":"Level 3 engineering maintenance apprenticeship","typical_duration":"3-4 years"},{"route":"vocational","detail":"Engineering T Level or college course, then a technician role","typical_duration":"2 years"},{"route":"apprenticeship","detail":"Progress later to HNC/HND or a degree apprenticeship","typical_duration":"2-4 years"}]',
   '["Mathematics","Physics","Design & Technology"]',
   'Taking things apart to understand them, and the satisfaction of a machine running again because you fixed it.',
   'Practical and mechanical ability, calm logical fault-finding, comfort working to safety procedures.',
   'Manufacturers and the people who rely on what they make -- food, medicines, vehicles, energy.',
   'Earn while you train with no student debt; shift work is common; clear progression into engineering and management.'),

  -- ---------- Computing, AI & Digital Technology ----------
  ('computing-ai-digital', 'software-developer', 'Software Developer',
   'Designs, writes, tests and improves the software behind apps, websites and the systems organisations run on.',
   'A short team stand-up, then a few hours building a new feature, reviewing a teammate''s code, fixing a bug a user reported, and talking with a designer about how something should work.',
   '[{"route":"university","detail":"Computer Science or Software Engineering degree","typical_duration":"3-4 years"},{"route":"apprenticeship","detail":"Level 4 software developer apprenticeship or a digital degree apprenticeship","typical_duration":"2-4 years"},{"route":"direct_entry","detail":"Self-taught or bootcamp, with a portfolio of real projects","typical_duration":"varies"}]',
   '["Mathematics","Computer Science"]',
   'Building things, solving puzzles, and seeing something you made being used by real people.',
   'Logical thinking, patience with detail, persistence when stuck, willingness to keep learning new tools.',
   'Anyone who uses technology -- from hospitals and schools to charities and small businesses.',
   'Many routes in and remote-friendly work, but entry-level roles are competitive and AI tools are changing what junior developers do.'),

  ('computing-ai-digital', 'cyber-security-analyst', 'Cyber Security Analyst',
   'Protects organisations'' systems and data by spotting threats, investigating incidents and closing weaknesses before attackers find them.',
   'Reviewing alerts from monitoring tools, investigating a suspicious login, writing up what happened, and helping colleagues fix a vulnerability found in a security test.',
   '[{"route":"apprenticeship","detail":"Level 3 cyber security technician or Level 4/6 cyber security apprenticeship","typical_duration":"2-4 years"},{"route":"university","detail":"Cyber Security or Computer Science degree","typical_duration":"3 years"},{"route":"direct_entry","detail":"IT support role first, then industry certifications","typical_duration":"varies"}]',
   '["Computer Science","Mathematics"]',
   'Investigating, outthinking an opponent, and protecting people from harm they never see.',
   'Analytical thinking, curiosity about how systems break, integrity and discretion with sensitive information.',
   'Businesses, public services and the people whose data and services depend on them staying safe.',
   'Long-term need across almost every sector; some roles involve on-call or shift work; certifications matter alongside qualifications.'),

  -- ---------- Medicine & Healthcare ----------
  ('medicine-healthcare', 'doctor', 'Doctor',
   'Diagnoses and treats illness and injury, working in hospitals, GP surgeries or specialist settings.',
   'Ward rounds with the team, assessing new patients, ordering and interpreting tests, explaining a diagnosis to a worried family, and handing over carefully at the end of a shift.',
   '[{"route":"university","detail":"Medical degree (usually 5 years; most medical schools ask for the UCAT admissions test), then the 2-year Foundation Programme","typical_duration":"5-6 years + 2 years"},{"route":"university","detail":"Graduate-entry medicine after a first degree","typical_duration":"4 years + 2 years"},{"route":"apprenticeship","detail":"Doctor degree apprenticeship (Level 7) -- very few places so far","typical_duration":"5 years + 2 years"}]',
   '["Chemistry","Biology","Mathematics or Physics"]',
   'Science applied directly to people, problem-solving under pressure, and lifelong learning.',
   'Strong science grades, resilience, clear communication, compassion, and working well in a team.',
   'Patients and families at some of the most important moments of their lives.',
   'Very secure long-term demand, but a long training path (specialty training adds 3-8+ years), competitive entry with admissions tests, and demanding hours.'),

  ('medicine-healthcare', 'nurse', 'Registered Nurse',
   'Plans and delivers care for patients, in one of four fields: adult, children''s, mental health or learning disability nursing.',
   'Taking handover, checking on each patient, giving medicines, spotting when someone is getting worse, updating doctors and families, and supporting a student nurse.',
   '[{"route":"university","detail":"Nursing degree in one of the four fields (NMC-approved)","typical_duration":"3 years"},{"route":"apprenticeship","detail":"Registered nurse degree apprenticeship","typical_duration":"about 4 years"},{"route":"vocational","detail":"Start as a healthcare support worker or nursing associate, then top up","typical_duration":"varies"}]',
   '["Biology","English","Mathematics"]',
   'Caring for people practically and personally, variety, and being trusted at difficult moments.',
   'Compassion, calm under pressure, observation, communication, and physical and emotional stamina.',
   'Patients of every age, in hospitals, the community, schools, prisons and homes.',
   'Consistently needed and many specialisms to move into; shift work and emotional demands are real.'),

  -- ---------- Science & Research ----------
  ('science-research', 'research-scientist', 'Research Scientist',
   'Designs and runs experiments or studies to answer open questions -- in universities, industry, or government labs.',
   'Planning an experiment, running it in the lab or on a computer, analysing the results, discovering something didn''t work and working out why, then discussing findings with the group.',
   '[{"route":"university","detail":"Science degree (often an integrated master''s)","typical_duration":"3-4 years"},{"route":"university","detail":"PhD for independent research roles","typical_duration":"3-4 years"},{"route":"apprenticeship","detail":"Scientist degree apprenticeship (Level 6), or Research scientist apprenticeship (Level 7)","typical_duration":"3-5 years"}]',
   '["Chemistry","Biology","Physics","Mathematics"]',
   'Curiosity, being first to understand something, and patient, careful work.',
   'Analytical and mathematical thinking, precision, persistence through failed experiments, clear writing.',
   'Everyone who benefits from new medicines, materials, technologies and understanding.',
   'Rewarding but long training; early academic careers often run on short fixed-term contracts, while industry roles tend to be more stable.'),

  ('science-research', 'laboratory-technician', 'Laboratory Technician',
   'Prepares, runs and maintains the experiments, samples and equipment that science depends on.',
   'Preparing solutions and samples, running tests to a strict procedure, recording results accurately, and keeping equipment calibrated and the lab safe.',
   '[{"route":"apprenticeship","detail":"Laboratory technician apprenticeship (Level 3), or Technician scientist (Level 5)","typical_duration":"2-3 years"},{"route":"vocational","detail":"Science T Level or college science course","typical_duration":"2 years"},{"route":"university","detail":"Science degree, or progress later via a degree apprenticeship","typical_duration":"3 years"}]',
   '["Chemistry","Biology","Mathematics"]',
   'Hands-on science, order and accuracy, being part of a team doing important work.',
   'Careful, methodical working, practical lab skills, and good record-keeping.',
   'Hospitals, schools, pharmaceutical and food companies, forensics and research teams.',
   'A practical way into science without a degree first, with real progression routes; a wide range of employers.'),

  -- ---------- Skilled Trades (+1, v19 has EV / Automotive Technician) ----------
  ('skilled-trades', 'plumbing-heating-engineer', 'Plumbing & Heating Engineer',
   'Installs and repairs water, heating and gas systems -- increasingly including heat pumps and other low-carbon heating.',
   'Driving between jobs: fixing a leak in the morning, servicing a boiler, then working on a new heat pump installation and explaining to the homeowner how to use it.',
   '[{"route":"apprenticeship","detail":"Level 3 plumbing and domestic heating technician apprenticeship","typical_duration":"about 4 years"},{"route":"vocational","detail":"College plumbing course plus on-site experience","typical_duration":"2-3 years"},{"route":"direct_entry","detail":"Gas Safe registration for gas work; self-employment once experienced","typical_duration":"varies"}]',
   '["Mathematics","Science","Design & Technology"]',
   'Practical problem-solving, variety, and the independence of running your own day.',
   'Practical skill, reliability, customer communication, and comfort with physical work.',
   'Households and businesses who need warmth, clean water and safe gas -- and the move to low-carbon heating.',
   'Good self-employment potential and a growing low-carbon side; physically demanding and income depends on staying busy.'),

  -- ---------- Construction & Built Environment ----------
  ('construction-built-environment', 'civil-engineer', 'Civil Engineer',
   'Plans, designs and oversees the building of roads, bridges, railways, flood defences and water systems.',
   'Checking designs in the office in the morning, then on site in boots and hard hat seeing how the work is progressing and solving a problem the contractor has found.',
   '[{"route":"university","detail":"Accredited Civil Engineering degree (BEng or MEng)","typical_duration":"3-4 years"},{"route":"apprenticeship","detail":"Civil engineering degree apprenticeship, or Level 3 technician then progress","typical_duration":"3-5 years"},{"route":"direct_entry","detail":"Chartered status (ICE) after professional experience","typical_duration":"several years"}]',
   '["Mathematics","Physics"]',
   'Seeing large, lasting things you helped create, and mixing office and outdoor work.',
   'Strong maths, spatial thinking, problem-solving, and teamwork with many trades and professions.',
   'Whole communities -- safe travel, clean water, protection from flooding.',
   'Long-term infrastructure need; work can follow projects to different locations.'),

  ('construction-built-environment', 'quantity-surveyor', 'Quantity Surveyor',
   'Manages the costs of building projects -- estimating, tracking and controlling budgets from design to completion.',
   'Measuring quantities from drawings, pricing work, meeting the site team about a change in the design, and reporting where the budget stands.',
   '[{"route":"university","detail":"RICS-accredited quantity surveying degree","typical_duration":"3 years"},{"route":"apprenticeship","detail":"Chartered surveyor degree apprenticeship, or surveying technician (Level 3)","typical_duration":"2-5 years"},{"route":"university","detail":"Conversion master''s after a different degree","typical_duration":"1-2 years"}]',
   '["Mathematics","Business Studies","Geography"]',
   'Numbers with a real-world purpose, negotiation, and being part of building something.',
   'Numeracy, accuracy, organisation, and confidence negotiating with clients and contractors.',
   'Clients, builders and the public -- keeping projects affordable and honest.',
   'A well-established profession with strong demand and degree-apprenticeship routes; tied to the health of the construction industry.'),

  -- ---------- Business & Entrepreneurship (+1, v19 has Electrical Installation -> Enterprise) ----------
  ('business-entrepreneurship', 'project-manager', 'Project Manager',
   'Plans and leads projects -- organising people, time, money and risks so that something gets delivered well.',
   'Checking progress against the plan, chairing a team meeting, chasing a delayed task, updating the client, and deciding what to do about a new risk.',
   '[{"route":"apprenticeship","detail":"Level 4 associate project manager or Level 6 project management degree apprenticeship","typical_duration":"2-4 years"},{"route":"university","detail":"Any degree, then project work and qualifications (e.g. APM)","typical_duration":"3 years + experience"},{"route":"direct_entry","detail":"Move in from a technical or operational role","typical_duration":"varies"}]',
   '["English","Mathematics","Business Studies"]',
   'Bringing order to complexity and seeing a plan become reality.',
   'Organisation, communication, calm decision-making, and leading people you don''t formally manage.',
   'Any organisation delivering change -- buildings, software, events, charities, public services.',
   'Transferable across almost every sector; usually reached after some experience rather than straight from school.'),

  -- ---------- Finance & Economics ----------
  ('finance-economics', 'accountant', 'Accountant',
   'Records, checks and advises on organisations'' finances -- from audits and tax to helping businesses plan.',
   'Reviewing a client''s accounts, querying numbers that don''t add up, preparing a tax return, and explaining to a business owner what their figures mean.',
   '[{"route":"apprenticeship","detail":"Accountancy apprenticeship (AAT at Level 3/4, chartered at Level 7)","typical_duration":"2-5 years"},{"route":"university","detail":"Any degree, then a professional qualification (ACA, ACCA or CIMA)","typical_duration":"3 years + about 3 years"},{"route":"direct_entry","detail":"School-leaver programmes at accountancy firms","typical_duration":"4-5 years"}]',
   '["Mathematics","English","Business Studies or Economics"]',
   'Order, accuracy, and understanding how organisations really work.',
   'Numeracy, attention to detail, integrity, and explaining numbers clearly.',
   'Businesses, charities, families and public bodies who need honest, accurate finances.',
   'Widely needed with clear progression; exam-heavy training alongside work, and routine tasks are increasingly automated.'),

  ('finance-economics', 'economist', 'Economist',
   'Studies how money, resources and choices work across a society, and uses data to advise governments, businesses and charities.',
   'Analysing a dataset, building a model of how a policy might affect families, writing a short briefing for decision-makers, and discussing it with colleagues.',
   '[{"route":"university","detail":"Economics degree; a master''s is common for professional roles","typical_duration":"3-4 years"},{"route":"apprenticeship","detail":"Professional economist degree apprenticeship","typical_duration":"3-4 years"},{"route":"direct_entry","detail":"Government Economic Service or graduate schemes","typical_duration":"varies"}]',
   '["Mathematics","Economics"]',
   'Big questions about fairness, poverty and prosperity, answered with evidence.',
   'Strong maths and statistics, critical thinking, and clear writing.',
   'Society as a whole -- better public decisions about tax, jobs, housing and development.',
   'Strong need for analytical skills; competitive, and maths at A level is usually expected.'),

  -- ---------- Law & Justice ----------
  ('law-justice', 'solicitor', 'Solicitor',
   'Advises clients on legal matters and acts for them -- in areas from family and housing law to business and crime.',
   'Meeting a client, researching the law that applies, drafting documents, negotiating with the other side, and preparing a case with a barrister.',
   '[{"route":"university","detail":"Degree in any subject, then the SQE exams and 2 years'' qualifying work experience","typical_duration":"5-6 years in total"},{"route":"apprenticeship","detail":"Solicitor apprenticeship (Level 7), starting after A levels","typical_duration":"about 6 years"},{"route":"vocational","detail":"Paralegal or CILEx route, then qualify","typical_duration":"varies"}]',
   '["English","History","any essay-based subject"]',
   'Justice, argument, solving real people''s problems, careful reading.',
   'Clear writing, attention to detail, reasoning, discretion, and steady judgement.',
   'Individuals, families and organisations who need someone to stand with them in the legal system.',
   'Several routes now, including no-degree apprenticeships; pay varies enormously between high-street and corporate law.'),

  ('law-justice', 'barrister', 'Barrister',
   'Specialist advocate who represents people in court and gives expert legal opinions.',
   'Reading case papers early, meeting a client before a hearing, presenting arguments and questioning witnesses in court, then preparing for tomorrow''s case.',
   '[{"route":"university","detail":"Law degree, or another degree plus a law conversion course","typical_duration":"3-4 years"},{"route":"vocational","detail":"Bar course (vocational component), joining an Inn of Court","typical_duration":"1-2 years"},{"route":"direct_entry","detail":"Pupillage (training under a barrister), then practice","typical_duration":"1 year"}]',
   '["English","History","any essay-based subject"]',
   'Public speaking, argument, and standing up for someone in a decisive moment.',
   'Persuasive speaking and writing, quick thinking, resilience, and mastery of detail.',
   'People facing courts, including some of the most vulnerable people in society.',
   'Highly competitive (pupillages are scarce) and most barristers are self-employed, so early income is uncertain.'),

  -- ---------- Education & Teaching ----------
  ('education-teaching', 'secondary-teacher', 'Secondary School Teacher',
   'Teaches a subject to students aged 11-18 and supports their wider growth.',
   'Teaching five lessons, marking, a quick chat with a student who is struggling, a department meeting, and planning tomorrow''s lessons.',
   '[{"route":"university","detail":"Degree, then postgraduate teacher training with QTS (PGCE or school-based)","typical_duration":"3 years + 1 year"},{"route":"direct_entry","detail":"Teach First -- salaried, school-based training for graduates (QTS after year 1)","typical_duration":"2 years"},{"route":"university","detail":"Undergraduate degree with QTS (e.g. BA/BSc with QTS)","typical_duration":"3-4 years"},{"route":"apprenticeship","detail":"Teacher degree apprenticeship (no degree needed to start) or postgraduate teaching apprenticeship","typical_duration":"up to 4 years / about 1 year"}]',
   '["The subject you want to teach","English","Mathematics"]',
   'Your subject, young people, and seeing someone finally understand.',
   'Clear explanation, patience, organisation, confidence in front of a group, and resilience.',
   'Young people and, through them, families and communities.',
   'Steady, long-term demand (especially maths, sciences and languages, where training bursaries often exist); workload is a real consideration.'),

  ('education-teaching', 'early-years-educator', 'Early Years Educator',
   'Cares for and teaches children from birth to five in nurseries, pre-schools and reception settings.',
   'Welcoming children and parents, leading play-based activities, reading stories, noticing each child''s development, and keeping records.',
   '[{"route":"apprenticeship","detail":"Level 3 early years educator apprenticeship","typical_duration":"18 months-2 years"},{"route":"vocational","detail":"Education and Early Years T Level or college course","typical_duration":"2 years"},{"route":"university","detail":"Early childhood degree, then Early Years Teacher Status","typical_duration":"3-4 years"}]',
   '["English","Mathematics"]',
   'Young children, creativity, play, and being part of their earliest years.',
   'Warmth, patience, energy, observation, and reliability.',
   'Children at their most formative stage, and the families who trust you with them.',
   'Widely needed and easy to start; pay at entry level is modest, with progression into leadership or teaching.'),

  -- ---------- Creative Industries ----------
  ('creative-industries', 'graphic-designer', 'Graphic Designer',
   'Creates visual communication -- logos, posters, packaging, websites and social media graphics.',
   'Reading a client brief, sketching ideas, building designs on screen, presenting options, and refining them after feedback.',
   '[{"route":"university","detail":"Graphic design or visual communication degree (often after an art foundation year)","typical_duration":"3-4 years"},{"route":"vocational","detail":"College art and design course","typical_duration":"1-2 years"},{"route":"apprenticeship","detail":"Creative or digital design apprenticeship","typical_duration":"1-2 years"}]',
   '["Art & Design","Graphic Communication","English"]',
   'Visual creativity, ideas, and making messages people notice and remember.',
   'Visual flair, design software skills, taking feedback well, and meeting deadlines.',
   'Businesses, charities and causes who need to communicate clearly.',
   'Your portfolio matters more than any certificate; competitive, often freelance, and AI tools are reshaping some tasks.'),

  ('creative-industries', 'music-producer', 'Musician / Music Producer',
   'Writes, performs, records or produces music -- for artists, film, games, churches, events or your own projects.',
   'Working on a track in the studio, collaborating with an artist, mixing and editing, then teaching a lesson or playing a gig in the evening.',
   '[{"route":"university","detail":"Music, music production or conservatoire degree","typical_duration":"3-4 years"},{"route":"vocational","detail":"College music technology or performance course","typical_duration":"1-2 years"},{"route":"direct_entry","detail":"Build a body of work and network, often alongside other work","typical_duration":"varies"}]',
   '["Music","Music Technology"]',
   'Music itself, creating, performing, and connecting with people through sound.',
   'Musical skill, discipline to practise, technical know-how, and self-promotion.',
   'Audiences, worship and community life, and other artists.',
   'Most musicians build a "portfolio career" (teaching, sessions, events, production); income is often irregular, especially early on.'),

  -- ---------- Media & Communications ----------
  ('media-communications', 'journalist', 'Journalist',
   'Finds, checks and tells true stories -- in print, online, broadcast or podcasts.',
   'Checking the news, chasing a lead by phone, interviewing someone, verifying facts, writing to a deadline, and pitching tomorrow''s story.',
   '[{"route":"vocational","detail":"NCTJ-accredited diploma","typical_duration":"under 1 year (intensive)"},{"route":"university","detail":"Journalism degree, or any degree plus a postgraduate NCTJ course","typical_duration":"3 years (+1 year postgraduate)"},{"route":"apprenticeship","detail":"Journalist apprenticeship (Level 5, or the newer Level 6), which includes the NCTJ National Qualification in Journalism","typical_duration":"18 months-2 years"}]',
   '["English","History","Media Studies"]',
   'Curiosity, truth-telling, and holding the powerful to account.',
   'Clear writing, persistence, people skills, and accuracy under pressure.',
   'The public''s right to know -- local communities as much as national audiences.',
   'Competitive and changing as traditional media shrinks; flexible skills (video, data, audio) help a lot.'),

  ('media-communications', 'digital-marketing-executive', 'Digital Marketing Executive',
   'Helps organisations reach people online through social media, email, search and content.',
   'Scheduling social posts, checking which campaign performed best, writing an email newsletter, and planning content for a new launch.',
   '[{"route":"apprenticeship","detail":"Multi-channel marketer apprenticeship (Level 3), Marketing executive (Level 4) or Digital marketer degree apprenticeship (Level 6)","typical_duration":"18 months-3 years"},{"route":"university","detail":"Marketing, business or communications degree","typical_duration":"3 years"},{"route":"direct_entry","detail":"Start with a portfolio of real accounts or projects","typical_duration":"varies"}]',
   '["English","Business Studies","Media Studies"]',
   'Creativity mixed with data, and seeing what makes people respond.',
   'Writing, analytical thinking, creativity, and keeping up with fast-changing platforms.',
   'Businesses, charities and churches trying to reach the people they exist for.',
   'Many entry routes and skills transfer across sectors; tools change fast and some tasks are being automated.'),

  -- ---------- Public Service & Government ----------
  ('public-service-government', 'civil-service-policy-adviser', 'Civil Service Policy Adviser',
   'Researches problems and advises ministers on how government should act -- on education, health, crime, climate and more.',
   'Reading evidence, meeting experts and frontline staff, drafting a short submission with options for a minister, and responding to a question from Parliament.',
   '[{"route":"direct_entry","detail":"Civil Service Fast Stream (graduate scheme -- needs a degree)","typical_duration":"about 3 years"},{"route":"apprenticeship","detail":"Civil Service apprenticeship, e.g. Level 4 policy officer","typical_duration":"about 18 months"},{"route":"direct_entry","detail":"Join at an administrative grade and work up","typical_duration":"varies"}]',
   '["English","History","Politics","Economics"]',
   'Big public questions, fairness, and working behind the scenes on things that affect millions.',
   'Clear writing, analysis, balanced judgement, and working with people who disagree.',
   'The whole country -- especially those most affected by public decisions.',
   'Stable with good training and many departments to move between; politically neutral by rule, and change can be slow.'),

  ('public-service-government', 'town-planner', 'Town Planner',
   'Shapes how towns and cities grow -- deciding where homes, schools, parks and transport should go.',
   'Assessing a planning application, visiting the site, meeting residents with concerns, and writing a recommendation for councillors.',
   '[{"route":"university","detail":"RTPI-accredited planning degree, or any degree plus an accredited planning master''s","typical_duration":"3-4 years"},{"route":"apprenticeship","detail":"Chartered town planner degree apprenticeship (Level 7)","typical_duration":"about 5 years"},{"route":"direct_entry","detail":"Start as a planning assistant and study part-time for an accredited qualification","typical_duration":"varies"}]',
   '["Geography","English","Mathematics"]',
   'Places, communities, and long-term thinking about how people live.',
   'Analysis, negotiation, balancing competing interests, and clear writing.',
   'Local communities and future residents who don''t have a voice yet.',
   'Steady need, especially in councils; decisions can be controversial and mean handling public frustration.'),

  -- ---------- Defence & Emergency Services ----------
  ('defence-emergency-services', 'police-officer', 'Police Officer',
   'Keeps communities safe -- responding to emergencies, investigating crime, and protecting vulnerable people.',
   'Briefing at the start of a shift, attending a domestic incident, taking statements, patrolling, dealing with paperwork, and visiting a school or community group.',
   '[{"route":"apprenticeship","detail":"Police constable degree apprenticeship (Level 6) -- train and earn a degree in professional policing practice","typical_duration":"3 years"},{"route":"direct_entry","detail":"Police Constable Entry Programme (PCEP) -- no degree needed, train on the job; not every force offers it at any one time, so check the force you''d join","typical_duration":"2 years"},{"route":"direct_entry","detail":"Degree Holder Entry Programme, for those who already have a degree in any subject","typical_duration":"2 years"},{"route":"university","detail":"Pre-join Professional Policing degree, then apply to a force (within 5 years)","typical_duration":"3 years"}]',
   '["English","any subjects (character and fitness matter more)"]',
   'Protecting people, variety, teamwork, and never knowing exactly what the day holds.',
   'Integrity, calm under pressure, communication, judgement, and physical fitness.',
   'Victims, vulnerable people, and whole communities.',
   'Secure employment and many specialisms; shift work, exposure to distressing situations, and public scrutiny.'),

  ('defence-emergency-services', 'firefighter', 'Firefighter',
   'Responds to fires, road collisions, floods and rescues, and works to prevent emergencies before they happen.',
   'Equipment checks and training drills at the station, a fire safety visit to an elderly resident, then a callout to a road traffic collision.',
   '[{"route":"direct_entry","detail":"Apply to your local fire and rescue service: fitness, aptitude and practical tests","typical_duration":"recruitment then several months'' initial training"},{"route":"apprenticeship","detail":"Operational firefighter apprenticeship","typical_duration":"2-3 years"},{"route":"direct_entry","detail":"On-call (part-time) firefighter alongside another job","typical_duration":"varies"}]',
   '["English","Mathematics","Science"]',
   'Physical, practical, team-based work that directly saves lives.',
   'Fitness, courage, teamwork, calm thinking, and practical skill.',
   'Anyone in danger -- and communities through prevention work.',
   'Very competitive recruitment (vacancies are irregular); shift patterns and physical risk.'),

  -- ---------- Environment & Sustainability ----------
  ('environment-sustainability', 'environmental-consultant', 'Environmental Consultant',
   'Advises organisations on reducing environmental harm -- assessing pollution, wildlife, carbon and climate risks.',
   'Out on a site survey in the morning taking samples, back at the desk analysing data, then writing a report with recommendations for a client.',
   '[{"route":"university","detail":"Environmental science, geography, ecology or engineering degree; master''s common","typical_duration":"3-4 years"},{"route":"apprenticeship","detail":"Environmental practitioner degree apprenticeship","typical_duration":"3-4 years"}]',
   '["Geography","Biology","Chemistry"]',
   'Care for creation and the natural world, fieldwork, and practical solutions.',
   'Scientific understanding, data analysis, report writing, and persuading clients.',
   'Ecosystems, communities affected by pollution, and future generations.',
   'Growing need as climate and nature rules tighten; some roles depend on the construction and development cycle.'),

  ('environment-sustainability', 'wind-turbine-technician', 'Wind Turbine Technician',
   'Installs, inspects and maintains wind turbines, on land and offshore.',
   'Climbing a turbine tower after safety checks, diagnosing a fault in the generator or electronics, carrying out repairs, and logging the work.',
   '[{"route":"apprenticeship","detail":"Level 3 engineering apprenticeship, e.g. maintenance and operations engineering technician or engineering maintenance technician","typical_duration":"3-4 years"},{"route":"vocational","detail":"Engineering college course plus industry safety training (GWO)","typical_duration":"1-2 years"},{"route":"direct_entry","detail":"Move across from electrical, mechanical or forces engineering","typical_duration":"varies"}]',
   '["Mathematics","Physics","Design & Technology"]',
   'Being outdoors, practical engineering, and working on clean energy.',
   'Mechanical and electrical skills, head for heights, fitness, and teamwork.',
   'The move to clean energy and the communities it powers.',
   'Strong growth area as renewables expand; offshore work can mean rotations away from home and physical demands.'),

  -- ---------- Agriculture & Food ----------
  ('agriculture-food', 'farm-manager', 'Farm Manager',
   'Runs a farm -- growing crops or raising livestock, managing staff, machinery, land and the business.',
   'An early start checking animals or crops, planning the week''s work with the team, repairing machinery, doing paperwork, and checking the weather.',
   '[{"route":"vocational","detail":"Agricultural college course","typical_duration":"1-3 years"},{"route":"apprenticeship","detail":"Agriculture or livestock apprenticeship (Level 2/3), then progress","typical_duration":"2-3 years"},{"route":"university","detail":"Agriculture or farm business management degree","typical_duration":"3 years"}]',
   '["Biology","Geography","Business Studies"]',
   'Land, animals, seasons, and producing real food.',
   'Practical ability, business sense, resilience, and long hours outdoors.',
   'Everyone who eats -- and the care of land for the next generation.',
   'Strong vocation for many but tied to weather, prices and land access; easier with a family farm or by working up through management roles.'),

  ('agriculture-food', 'food-scientist', 'Food Scientist / Technologist',
   'Develops new food products and makes sure food is safe, nutritious and consistent.',
   'Testing a recipe in the development kitchen, checking safety data, visiting the factory to solve a production problem, and running a taste panel.',
   '[{"route":"university","detail":"Food science, nutrition or chemistry degree","typical_duration":"3-4 years"},{"route":"apprenticeship","detail":"Food technologist apprenticeship (Level 3) or food industry degree apprenticeship","typical_duration":"2-4 years"}]',
   '["Chemistry","Biology","Food Preparation & Nutrition"]',
   'Science you can taste, creativity, and improving what people eat.',
   'Scientific method, attention to detail, creativity, and teamwork.',
   'Public health and everyone who buys food.',
   'The UK''s food and drink manufacturing sector is large and needs scientists; less widely known, so less crowded.'),

  -- ---------- Transport, Aviation & Logistics ----------
  ('transport-aviation-logistics', 'airline-pilot', 'Airline Pilot',
   'Flies passenger or cargo aircraft, responsible for safety from pre-flight checks to landing.',
   'Briefing with the crew, checking the weather and flight plan, flying one or more sectors, handling any problems calmly, and completing logs.',
   '[{"route":"vocational","detail":"Flight training (integrated or modular) to a Commercial Pilot Licence with ''frozen'' ATPL theory -- full ATPL comes later, after 1,500 flying hours","typical_duration":"18 months-3 years"},{"route":"direct_entry","detail":"Airline cadet schemes, some sponsored","typical_duration":"about 2 years"},{"route":"direct_entry","detail":"Train as a pilot in the RAF, Army or Navy","typical_duration":"several years"}]',
   '["Mathematics","Physics","English"]',
   'Flight, responsibility, travel, and mastery of a complex skill.',
   'Calm decision-making, coordination, maths and physics understanding, and teamwork.',
   'Passengers and crew who trust you with their lives; global connection and trade.',
   'Training is very expensive unless sponsored; a Class 1 medical is required; hiring rises and falls with the airline industry.'),

  ('transport-aviation-logistics', 'logistics-supply-chain-manager', 'Logistics / Supply Chain Manager',
   'Makes sure goods get from where they''re made to where they''re needed -- on time, at the right cost.',
   'Checking deliveries and stock levels, solving a delay at a port, planning routes with the transport team, and meeting a supplier.',
   '[{"route":"apprenticeship","detail":"Supply chain apprenticeships at Level 3, 4 or 6 (degree)","typical_duration":"1-4 years"},{"route":"university","detail":"Logistics, supply chain or business degree","typical_duration":"3 years"},{"route":"direct_entry","detail":"Work up from warehouse or transport operations","typical_duration":"varies"}]',
   '["Mathematics","Geography","Business Studies"]',
   'Solving puzzles at scale, pace, and keeping things moving.',
   'Organisation, problem-solving, numeracy, and calm communication when things go wrong.',
   'Shops, hospitals, businesses and everyone who relies on goods arriving.',
   'Broad, steady demand and many ways in; some roles involve shift work and pressure when supply chains are disrupted.'),

  -- ---------- Sport & Human Performance ----------
  ('sport-human-performance', 'sports-coach', 'Sports Coach',
   'Teaches skills, tactics and fitness, and helps people of all ages enjoy and improve at sport.',
   'Planning a session, coaching a group after school, giving feedback to individual players, and running a match at the weekend.',
   '[{"route":"vocational","detail":"Coaching qualifications from the sport''s governing body","typical_duration":"weeks-months per level"},{"route":"apprenticeship","detail":"Community activator coach (Level 2), Community sport and health officer (Level 3) or Sports coach (Level 4) apprenticeship","typical_duration":"1-2 years"},{"route":"university","detail":"Sports coaching or sport science degree","typical_duration":"3 years"}]',
   '["PE","Biology"]',
   'Sport, encouraging people, and seeing them grow in skill and confidence.',
   'Communication, patience, leadership, and knowledge of your sport.',
   'Young people and communities -- health, belonging, and character.',
   'Lots of part-time and sessional work; full-time roles are fewer, so many coaches combine roles (e.g. coaching plus teaching).'),

  ('sport-human-performance', 'sport-exercise-scientist', 'Sport & Exercise Scientist',
   'Uses physiology, psychology and biomechanics to help athletes perform better and people live healthier lives.',
   'Running fitness tests with athletes, analysing performance data, advising coaches on training load, and planning recovery.',
   '[{"route":"university","detail":"Sport and exercise science degree; master''s common","typical_duration":"3-4 years"},{"route":"direct_entry","detail":"BASES accreditation after supervised experience","typical_duration":"2+ years"}]',
   '["Biology","PE","Chemistry or Mathematics"]',
   'Sport and science together, and helping people reach their potential.',
   'Science and data skills, communication with coaches and athletes, and curiosity.',
   'Athletes, patients in exercise rehab, and public health.',
   'Elite sport jobs are few and competitive; there are broader openings in health, fitness and research.'),

  -- ---------- Social Care & Community Work ----------
  ('social-care-community-work', 'social-worker', 'Social Worker',
   'Supports and protects children, families and adults facing difficult circumstances.',
   'Visiting a family at home, assessing a child''s safety, meeting a school and health visitor, writing up records, and attending a planning meeting.',
   '[{"route":"university","detail":"Social work degree (approved by Social Work England)","typical_duration":"3 years"},{"route":"university","detail":"Master''s in social work, or a graduate fast-track scheme such as Approach Social Work or Step Up to Social Work","typical_duration":"about 2 years"},{"route":"apprenticeship","detail":"Social worker degree apprenticeship","typical_duration":"3 years"}]',
   '["English","Sociology","Psychology"]',
   'Justice, protecting the vulnerable, and walking with people through hard times.',
   'Empathy with firmness, resilience, clear judgement, and careful record-keeping.',
   'Children, families and adults at risk -- often people society overlooks.',
   'Strong, ongoing demand; caseloads and emotional strain are real, so good supervision and support matter.'),

  ('social-care-community-work', 'youth-worker', 'Youth Worker',
   'Supports young people''s personal and social growth through clubs, projects, mentoring and outreach.',
   'Setting up an evening youth club, running a group discussion, a one-to-one with a young person going through a tough time, and planning a residential trip.',
   '[{"route":"vocational","detail":"Level 2/3 youth work qualification","typical_duration":"under 1 year"},{"route":"apprenticeship","detail":"Youth support worker (Level 3) or youth worker degree apprenticeship (Level 6)","typical_duration":"2-3 years"},{"route":"university","detail":"National Youth Agency-recognised youth and community work degree","typical_duration":"3 years"}]',
   '["English","Sociology","any subjects"]',
   'Young people, relationships, and seeing someone discover who they can be.',
   'Relationship-building, listening, boundaries, creativity, and resilience.',
   'Young people and communities -- including churches and charities.',
   'Meaningful work often in charities and churches; funding can be short-term and evening/weekend hours are normal.'),

  -- ---------- Psychology & Human Behaviour ----------
  ('psychology-human-behaviour', 'clinical-psychologist', 'Clinical Psychologist',
   'Assesses and treats people with mental health difficulties using evidence-based psychological therapies.',
   'Therapy sessions with clients, a team meeting about a complex case, supervising a trainee, and writing an assessment report.',
   '[{"route":"university","detail":"BPS-accredited psychology degree (or conversion course)","typical_duration":"3 years"},{"route":"direct_entry","detail":"Relevant experience, e.g. assistant psychologist","typical_duration":"1-3 years"},{"route":"university","detail":"Doctorate in Clinical Psychology (NHS-funded, very competitive)","typical_duration":"3 years"}]',
   '["Psychology","Biology","Mathematics"]',
   'Understanding people deeply and helping them heal.',
   'Empathy, scientific thinking, listening, and emotional resilience.',
   'People struggling with their mental health, and their families.',
   'Rewarding and respected, but a long, competitive path; many people find related roles (therapist, wellbeing practitioner) along the way.'),

  ('psychology-human-behaviour', 'counsellor', 'Counsellor / Psychotherapist',
   'Helps people talk through and work on emotional difficulties, relationships and life changes.',
   'Several one-to-one sessions, writing brief notes, and a supervision meeting to reflect on your own practice.',
   '[{"route":"vocational","detail":"Introductory counselling courses (Level 2-3), then an accredited diploma (Level 4+)","typical_duration":"3-4 years part-time"},{"route":"university","detail":"Counselling or psychotherapy degree or master''s","typical_duration":"2-4 years"}]',
   '["Psychology","English","Sociology"]',
   'Listening, being present for people, and seeing them grow.',
   'Empathy, deep listening, self-awareness, and confidentiality.',
   'People in distress, schools, workplaces and faith communities.',
   'Often entered as a second career; many counsellors are self-employed or part-time, and building a full caseload takes time.'),

  -- ---------- Design & Architecture ----------
  ('design-architecture', 'architect', 'Architect',
   'Designs buildings and spaces, from homes and schools to churches and city centres, and sees them through to construction.',
   'Sketching ideas with a client, developing drawings and 3D models, working with engineers on the structure, and visiting site to check progress.',
   '[{"route":"university","detail":"Architecture degree (Part 1), master''s (Part 2), practical experience and Part 3 exam","typical_duration":"about 7 years in total"},{"route":"apprenticeship","detail":"Architect degree apprenticeship (Level 7) or architectural assistant (Level 6)","typical_duration":"4-7 years"}]',
   '["Mathematics","Art & Design","Physics"]',
   'Creativity with purpose, and shaping places people will use for generations.',
   'Visual and spatial creativity, technical understanding, persistence, and communication.',
   'The people who live, learn, worship and work in the spaces you design.',
   'A long training path and modest early pay compared with its length; tied to the construction cycle. Must register with ARB to use the title "architect".'),

  ('design-architecture', 'ux-designer', 'UX Designer',
   'Designs how apps and websites work for the people using them -- making technology clear, useful and fair.',
   'Interviewing users, sketching screens, building a clickable prototype, watching someone test it, and improving the design with the developers.',
   '[{"route":"university","detail":"Design, psychology, or computing degree","typical_duration":"3 years"},{"route":"apprenticeship","detail":"Digital user experience (UX) professional apprenticeship (Level 6)","typical_duration":"about 3 years"},{"route":"direct_entry","detail":"Bootcamp or self-taught, with a strong portfolio","typical_duration":"varies"}]',
   '["Art & Design","Computer Science","Psychology"]',
   'Understanding people and designing things that make life easier.',
   'Empathy, visual design skills, research skills, and comfort with feedback.',
   'Everyone who uses technology -- including people often left out, like older or disabled users.',
   'Good demand across sectors, but competitive at entry level; your portfolio matters most.')

) AS v(family_slug, slug, title, summary, day_in_life, entry_routes, typical_subjects, love_notes, ability_notes, service_notes, viability_notes)
JOIN mentorship.vocation_career_families f ON f.slug = v.family_slug
ON CONFLICT (slug) DO UPDATE SET
  family_id            = EXCLUDED.family_id,
  title                = EXCLUDED.title,
  summary              = EXCLUDED.summary,
  day_in_life          = EXCLUDED.day_in_life,
  entry_routes         = EXCLUDED.entry_routes,
  typical_subjects     = EXCLUDED.typical_subjects,
  love_notes           = EXCLUDED.love_notes,
  ability_notes        = EXCLUDED.ability_notes,
  service_notes        = EXCLUDED.service_notes,
  viability_notes      = EXCLUDED.viability_notes,
  labour_market_source = EXCLUDED.labour_market_source,
  updated_at           = now();

NOTIFY pgrst, 'reload schema';

-- ============================================
-- Confirm: expect 42 profiles in total, and every family with >= 2
-- (Engineering, Skilled Trades and Business have 2 each including v19's).
-- ============================================
SELECT f.name, count(p.id) AS profiles
FROM mentorship.vocation_career_families f
LEFT JOIN mentorship.vocation_career_profiles p ON p.family_id = f.id
GROUP BY f.name, f.sort_order
ORDER BY f.sort_order;
