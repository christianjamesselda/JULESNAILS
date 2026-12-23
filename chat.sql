BEGIN;
CREATE TABLE chat_threads (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text UNIQUE NOT NULL, name text NOT NULL,
 notes text DEFAULT '' NOT NULL, archived boolean DEFAULT false NOT NULL,
 updated timestamptz DEFAULT now() NOT NULL
);
CREATE TABLE chat_keys (
 hash text PRIMARY KEY, email text NOT NULL, name text NOT NULL,
 session boolean DEFAULT false, expires timestamptz NOT NULL
);
CREATE TABLE chat_limits (bucket text PRIMARY KEY, hits int NOT NULL, expires timestamptz NOT NULL);
CREATE TABLE chat_participants (
 thread uuid REFERENCES chat_threads ON DELETE CASCADE, studio boolean,
 seen bigint DEFAULT 0, delivered bigint DEFAULT 0, typing timestamptz,
 due timestamptz, notified boolean DEFAULT false,
 PRIMARY KEY(thread,studio)
);
CREATE TABLE chat_messages (
 id bigserial PRIMARY KEY, thread uuid NOT NULL, studio boolean NOT NULL,
 nonce uuid NOT NULL, body text NOT NULL, created timestamptz DEFAULT clock_timestamp(),
 reply bigint, UNIQUE(thread,id), UNIQUE(thread,studio,nonce),
 FOREIGN KEY(thread,studio) REFERENCES chat_participants,
 FOREIGN KEY(thread,reply) REFERENCES chat_messages(thread,id)
);
CREATE TABLE chat_images (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), thread uuid NOT NULL, studio boolean NOT NULL,
 message bigint, preview text NOT NULL, photo text NOT NULL, created timestamptz DEFAULT now(),
 FOREIGN KEY(thread,studio) REFERENCES chat_participants, FOREIGN KEY(thread,message) REFERENCES chat_messages(thread,id)
);
CREATE INDEX ON chat_images(thread,message);
CREATE INDEX ON appointments(lower(trim(customer_email)));
CREATE VIEW chat_bookings AS SELECT t.id thread,a.id,a.booking_kind kind,a.status,
 to_char(a.appointment_date,'Mon DD, YYYY') AS day,to_char(a.start_time,'FMHH12:MI AM') AS hour,a.created_at
 FROM appointments a JOIN chat_threads t ON lower(trim(a.customer_email))=t.email;
CREATE TABLE chat_signing (secret uuid NOT NULL DEFAULT gen_random_uuid());
INSERT INTO chat_signing DEFAULT VALUES;
REVOKE ALL ON chat_signing FROM PUBLIC;
CREATE TABLE chat_config (id boolean PRIMARY KEY CHECK(id), welcome text, starters jsonb, quick jsonb);
INSERT INTO chat_config VALUES(true,$$Hi, lovely! ♡

Welcome to Jules Nail Studio!

Have a nail design in mind? Feel free to send your inspiration photos or ask me anything about your appointment. I'll get back to you as soon as I can.$$,
 '["Can you recreate this design?","How much would this cost?","Are you available on my preferred date?","What should I prepare before my appointment?"]',
 $$["Hi lovely! Thank you for reaching out to Jules Nail Studio. How can I help you today?","Feel free to send your nail inspiration so I can check the design and give you an estimated price.","Yes, we can do that design! I'll help you choose the best option for your nails.","Your appointment is confirmed. See you soon, lovely!","Thank you for your patience! I'll get back to you as soon as possible."]$$);
REVOKE ALL ON chat_config,chat_messages,chat_images,chat_keys,chat_threads,chat_participants,chat_bookings,chat_limits FROM PUBLIC;
CREATE TABLE chat_push(endpoint text PRIMARY KEY, subscription jsonb NOT NULL, thread uuid REFERENCES chat_threads ON DELETE CASCADE);
REVOKE ALL ON chat_push FROM PUBLIC;
CREATE FUNCTION chat_send(t uuid, sender boolean, token uuid, content text, quoted bigint, pics uuid[], delay_minutes int)
RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE mid bigint; attached int;
BEGIN
 PERFORM 1 FROM chat_threads WHERE id=t FOR UPDATE;
 IF EXISTS(SELECT 1 FROM chat_messages WHERE thread=t AND studio=sender AND nonce=token) THEN RETURN NULL; END IF;
 INSERT INTO chat_messages(thread,studio,nonce,body,reply) VALUES(t,sender,token,content,quoted) RETURNING id INTO mid;
 UPDATE chat_images SET message=mid WHERE thread=t AND studio=sender AND message IS NULL AND id=ANY(pics);
 GET DIAGNOSTICS attached = ROW_COUNT;
 IF attached<>cardinality(pics) THEN RAISE EXCEPTION 'Invalid attachments'; END IF;
 UPDATE chat_threads SET updated=clock_timestamp(),archived=false WHERE id=t;
 UPDATE chat_participants SET typing=null WHERE thread=t AND studio=sender;
 UPDATE chat_participants SET due=coalesce(due,now()+make_interval(mins=>delay_minutes))
 WHERE thread=t AND studio<>sender AND NOT notified;
 RETURN mid;
END $$;
REVOKE EXECUTE ON FUNCTION chat_send(uuid,boolean,uuid,text,bigint,uuid[],int) FROM PUBLIC;
COMMIT;
