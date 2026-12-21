import { CreationOptional, DataTypes, InferAttributes, InferCreationAttributes, Model, ModelStatic, Sequelize } from 'sequelize';
import { Logger } from './Logger.ts';
import { EnvConfig } from './EnvConfig.ts';
import path from 'node:path';
import { APIGuildMember, GuildMember } from 'discord.js';

export class DatabaseManager {
    private sequelize: Sequelize;
    private static _instance: DatabaseManager;
    public Users: ModelStatic<User>;

    public static get instance(): DatabaseManager {
        if (!DatabaseManager._instance) {
            DatabaseManager._instance = new DatabaseManager();
        }
        return DatabaseManager._instance;
    }

    constructor() {
        if (DatabaseManager._instance) {
            return DatabaseManager._instance;
        }
        Logger.log(`Creating DatabaseManager...`);
        DatabaseManager._instance = this;

        if (EnvConfig.database.dialect === `sqlite`) {
            const storagePath = path.resolve(EnvConfig.database.connectionString);
            Logger.log(`Using SQLite database at ${storagePath}`);
            this.sequelize = new Sequelize({
                dialect: EnvConfig.database.dialect,
                storage: storagePath,
                logging: false
            });
        } else if (EnvConfig.database.dialect === `postgres`) {
            Logger.log(`Using PostgreSQL database`);
            this.sequelize = new Sequelize(EnvConfig.database.connectionString, {
                dialect: EnvConfig.database.dialect,
                logging: false,
            });
        } else {
            process.exit(1); // unsupported database dialect
        }
    }

    public async connect() {
        Logger.log(`Connecting to database...`);
        return await this.sequelize.authenticate().then(() => {
            Logger.log(`Database connection successful.`);
        }).catch((error) => {
            Logger.error(`Database connection failed: ${error.message}`);
            process.exit(1);
        });
    }

    public async closeConnenction() {
        Logger.log(`Closing database connection...`);
        return await this.sequelize.close().then(() => {
            Logger.log(`Database connection closed.`);
        }).catch((error) => {
            Logger.error(`Failed to close database connection: ${error.message}`);
        });
    }

    public async init() {
        Logger.log(`Initializing DatabaseManager...`);

        await this.connect();
        this.loadTables();
        await this.sequelize.sync().then(() => {
            Logger.log(`Database synced successfully.`);
        }).catch((error) => {
            Logger.error(`Failed to sync database: ${error.message}`);
            process.exit(1);
        });
    }

    public loadTables() {
        Logger.log(`Loading database tables...`);

        this.Users = User.init({
            userId: {
                type: DataTypes.STRING,
                allowNull: false,
                primaryKey: true,
                unique: true
            },
            username: {
                type: DataTypes.STRING,
                allowNull: false
            },
            roleId: {
                type: DataTypes.STRING,
                allowNull: true,
                defaultValue: null
            }
        }, {
            sequelize: this.sequelize,
            tableName: `users`,
            timestamps: false,
        });
    }
}

export class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
    declare userId: string;
    declare username: string;
    declare roleId: string | null;


    public static async updateUser(member: GuildMember | APIGuildMember) {
        if (member.user.bot) {
            return null;
        }

        // find the role with the highest weight that the user has
        let highestWeightRoleId: string | null = null;
        for (const roleWeight of EnvConfig.settings.roleWeights) {
            if ((member instanceof GuildMember && member.roles.cache.has(roleWeight.roleId)) ||
                (Array.isArray(member.roles) && member.roles.includes(roleWeight.roleId))
            ) {
                if (!highestWeightRoleId) {
                    highestWeightRoleId = roleWeight.roleId;
                } else if (EnvConfig.settings.roleWeights.find(rw => rw.roleId === highestWeightRoleId)!.weight < roleWeight.weight) {
                    highestWeightRoleId = roleWeight.roleId;
                }
            }
        }

        if (highestWeightRoleId) {
            return await DatabaseManager.instance.Users.findOrCreate({
                where: { userId: member.user.id },
                defaults: { username: member.user.username, userId: member.user.id, roleId: highestWeightRoleId }
            }).then(async ([user, created]) => {
                if (created) {
                    Logger.info(`Created new user entry for ${member.user.username} (${member.user.id})`);
                } else {
                    await user.update({ 
                        roleId: highestWeightRoleId,
                        username: member.user.username
                    });
                }
                return user;
            }).catch(error => {
                Logger.error(`Failed to find or create user ${member.user.username} (${member.user.id}): ${error}`);
                return null;
            });
        } else {
            await DatabaseManager.instance.Users.destroy({
                where: { userId: member.user.id }
            }).catch(error => {
                Logger.error(`Failed to delete user ${member.user.username} (${member.user.id}): ${error}`);
            });
            return null;
        }
    }
}