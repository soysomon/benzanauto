const mongoose = require("mongoose");

let bcrypt;
try {
  bcrypt = require("bcryptjs");
} catch {
  bcrypt = require("bcrypt");
}

const { User } = require("../src/models/User");

async function main() {
  const email = process.argv[2];
  const password = process.argv[3];
  const name = process.argv[4] || "Super Admin";

  if (!email || !password) {
    console.error("Uso:");
    console.error('node backend/scripts/create-super-admin.cjs "admin@correo.com" "NuevaClave123!" "Super Admin"');
    process.exit(1);
  }

  const mongoUri =
    process.env.MONGODB_URI ||
    process.env.MONGO_URI ||
    process.env.DATABASE_URL;

  if (!mongoUri) {
    console.error("No encontré MONGODB_URI / MONGO_URI / DATABASE_URL");
    process.exit(1);
  }

  if (!User || !User.schema) {
    console.error("No se pudo cargar el modelo User correctamente.");
    process.exit(1);
  }

  await mongoose.connect(mongoUri);

  const passwordHash = await bcrypt.hash(password, 12);

  const set = {
    email,
    updatedAt: new Date(),
  };

  const setOnInsert = {
    createdAt: new Date(),
  };

  function hasPath(field) {
    return Boolean(User.schema.path(field));
  }

  function setIfPath(field, value) {
    if (hasPath(field)) set[field] = value;
  }

  function setOnInsertIfPath(field, value) {
    if (hasPath(field)) setOnInsert[field] = value;
  }

  setIfPath("name", name);
  setIfPath("username", email.split("@")[0]);
  setIfPath("firstName", name.split(" ")[0] || "Super");
  setIfPath("lastName", name.split(" ").slice(1).join(" ") || "Admin");

  if (hasPath("passwordHash")) {
    set.passwordHash = passwordHash;
  } else if (hasPath("password")) {
    set.password = passwordHash;
  } else {
    console.error("No encontré campo password/passwordHash en User.");
    await mongoose.disconnect();
    process.exit(1);
  }

  setIfPath("role", "superadmin");
  setIfPath("isAdmin", true);
  setIfPath("isSuperAdmin", true);
  setIfPath("active", true);
  setIfPath("isActive", true);
  setIfPath("status", "active");

  const result = await User.collection.updateOne(
    { email },
    {
      $set: set,
      $setOnInsert: setOnInsert,
    },
    { upsert: true }
  );

  console.log("Super admin creado/actualizado correctamente:");
  console.log({
    email,
    name,
    matched: result.matchedCount,
    modified: result.modifiedCount,
    upsertedId: result.upsertedId,
  });

  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error(error);
  await mongoose.disconnect();
  process.exit(1);
});
