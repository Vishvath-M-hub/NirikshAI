--
-- PostgreSQL database dump
--

\restrict DRgittP9RORTW8x7nTN2AWBjJ2nHO58mrLuQvG7vo9xIxrNdfDGfp90Qdk9SKJ6

-- Dumped from database version 18.6
-- Dumped by pg_dump version 18.6

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: applications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.applications (
    id integer NOT NULL,
    institution_id integer NOT NULL,
    application_type character varying(100) NOT NULL,
    status character varying(30) DEFAULT 'draft'::character varying NOT NULL,
    submitted_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    correction_notes character varying(2000),
    rejection_reason character varying(2000),
    CONSTRAINT application_status CHECK (((status)::text = ANY ((ARRAY['draft'::character varying, 'submitted'::character varying, 'under_review'::character varying, 'approved'::character varying, 'rejected'::character varying])::text[]))),
    CONSTRAINT ck_applications_type CHECK ((length(TRIM(BOTH FROM application_type)) > 0))
);


--
-- Name: applications_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.applications_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: applications_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.applications_id_seq OWNED BY public.applications.id;


--
-- Name: documents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.documents (
    id integer NOT NULL,
    application_id integer NOT NULL,
    original_filename character varying(255) NOT NULL,
    storage_key character varying(512),
    content_type character varying(255) NOT NULL,
    file_size integer NOT NULL,
    upload_status character varying(20) DEFAULT 'pending'::character varying NOT NULL,
    uploaded_at timestamp with time zone,
    CONSTRAINT ck_documents_content_type CHECK ((length(TRIM(BOTH FROM content_type)) > 0)),
    CONSTRAINT ck_documents_file_size CHECK ((file_size >= 0)),
    CONSTRAINT ck_documents_original_filename CHECK ((length(TRIM(BOTH FROM original_filename)) > 0)),
    CONSTRAINT ck_documents_storage_key CHECK (((storage_key IS NULL) OR (length(TRIM(BOTH FROM storage_key)) > 0))),
    CONSTRAINT document_upload_status CHECK (((upload_status)::text = ANY ((ARRAY['pending'::character varying, 'stored'::character varying, 'failed'::character varying])::text[])))
);


--
-- Name: documents_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.documents_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: documents_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.documents_id_seq OWNED BY public.documents.id;


--
-- Name: institutions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.institutions (
    id integer NOT NULL,
    name character varying(255) NOT NULL,
    institution_code character varying(50) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    contact_email character varying(255),
    CONSTRAINT ck_institutions_code CHECK ((length(TRIM(BOTH FROM institution_code)) > 0)),
    CONSTRAINT ck_institutions_name CHECK ((length(TRIM(BOTH FROM name)) > 0))
);


--
-- Name: institutions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.institutions_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: institutions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.institutions_id_seq OWNED BY public.institutions.id;


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id integer NOT NULL,
    username character varying(100) NOT NULL,
    password_hash character varying(256) NOT NULL,
    role character varying(20) NOT NULL,
    institution_id integer,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT users_role_check CHECK (((role)::text = ANY ((ARRAY['institution'::character varying, 'aicte_official'::character varying])::text[])))
);


--
-- Name: users_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.users_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: users_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.users_id_seq OWNED BY public.users.id;


--
-- Name: applications id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.applications ALTER COLUMN id SET DEFAULT nextval('public.applications_id_seq'::regclass);


--
-- Name: documents id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.documents ALTER COLUMN id SET DEFAULT nextval('public.documents_id_seq'::regclass);


--
-- Name: institutions id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.institutions ALTER COLUMN id SET DEFAULT nextval('public.institutions_id_seq'::regclass);


--
-- Name: users id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users ALTER COLUMN id SET DEFAULT nextval('public.users_id_seq'::regclass);


--
-- Data for Name: applications; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.applications (id, institution_id, application_type, status, submitted_at, created_at, correction_notes, rejection_reason) FROM stdin;
\.


--
-- Data for Name: documents; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.documents (id, application_id, original_filename, storage_key, content_type, file_size, upload_status, uploaded_at) FROM stdin;
\.


--
-- Data for Name: institutions; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.institutions (id, name, institution_code, created_at, contact_email) FROM stdin;
1	SIH26261 Test Institution - Document Upload	SIH26261-TEST-DOC-UPLOAD	2026-10-26 20:48:09.314629+05:30	institution1@example.com
2	SJCE	1	2026-10-28 08:47:01.6822+05:30	sjce@example.com
3	xyz	101	2026-10-28 10:32:12.947392+05:30	\N
4	abc	301	2026-10-28 10:43:28.668407+05:30	\N
5	ABS	1-234567189	2026-10-28 12:47:08.009651+05:30	\N
\.


--
-- Data for Name: users; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.users (id, username, password_hash, role, institution_id, created_at) FROM stdin;
2	official1	a3239cc8da00a7cd5abfc5f333e59b3bb6ccc830713be51077f9dedfd073d2f5	aicte_official	\N	2026-10-28 09:37:55.063643+05:30
1	institution1	3cc406e205fe29838dde3e8ae2d63d138f4cab26add698a0a54db47944cf4ee3	institution	1	2026-10-28 09:37:55.063643+05:30
\.


--
-- Name: applications_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.applications_id_seq', 1, false);


--
-- Name: documents_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.documents_id_seq', 1, false);


--
-- Name: institutions_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.institutions_id_seq', 5, true);


--
-- Name: users_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.users_id_seq', 2, true);


--
-- Name: applications applications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.applications
    ADD CONSTRAINT applications_pkey PRIMARY KEY (id);


--
-- Name: documents documents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.documents
    ADD CONSTRAINT documents_pkey PRIMARY KEY (id);


--
-- Name: institutions institutions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.institutions
    ADD CONSTRAINT institutions_pkey PRIMARY KEY (id);


--
-- Name: institutions uq_institutions_code; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.institutions
    ADD CONSTRAINT uq_institutions_code UNIQUE (institution_code);


--
-- Name: users uq_users_username; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT uq_users_username UNIQUE (username);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: ix_applications_institution_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_applications_institution_id ON public.applications USING btree (institution_id);


--
-- Name: ix_documents_application_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_documents_application_id ON public.documents USING btree (application_id);


--
-- Name: applications applications_institution_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.applications
    ADD CONSTRAINT applications_institution_id_fkey FOREIGN KEY (institution_id) REFERENCES public.institutions(id) ON DELETE CASCADE;


--
-- Name: documents documents_application_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.documents
    ADD CONSTRAINT documents_application_id_fkey FOREIGN KEY (application_id) REFERENCES public.applications(id) ON DELETE CASCADE;


--
-- Name: users users_institution_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_institution_id_fkey FOREIGN KEY (institution_id) REFERENCES public.institutions(id) ON DELETE SET NULL;


--
-- PostgreSQL database dump complete
--

\unrestrict DRgittP9RORTW8x7nTN2AWBjJ2nHO58mrLuQvG7vo9xIxrNdfDGfp90Qdk9SKJ6

