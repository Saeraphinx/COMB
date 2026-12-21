import { ButtonInteraction, GuildMember, MessageFlags } from "discord.js";
import { IAction } from "../../classes/Action.ts";
import { User } from "../../classes/Database.ts";
import { Logger } from "../../classes/Logger.ts";
import { checkIfValidInteraction, rejectInstigator } from "../../classes/Utils.ts";
import { VoteManager } from "../../classes/VoteManager.ts";

const action: IAction = {
    type: `button`,
    name: "addVote",
    // accepting an ongoing vote
    run: async (interaction) => {
        if (!checkIfValidInteraction(interaction, `button`, `addVote`)) {
            return;
        }

        const instigator = interaction.member;
        if (!(instigator instanceof GuildMember)) {
            Logger.error(`interaction memeber isn't guild member.`);
            return rejectInstigator(interaction, "An error occurred while processing your vote. Please try again later.");
        }
        const dbUser = await User.updateUser(instigator);
        if (!dbUser) {
            return rejectInstigator(interaction, "Unable to update user.");
        }

        if (!VoteManager.instance) {
            Logger.error("VoteManager instance is not initialized.");
            return rejectInstigator(interaction, "There is not an active vote.");
        }

        try {
            const buttonCustomId = JSON.parse(interaction.customId);
            if (!buttonCustomId || `cD` in buttonCustomId == false || `id` in buttonCustomId.cD == false) {
                return rejectInstigator(interaction, "Invalid button custom ID.");
            }
            
            if (buttonCustomId.cD.id !== VoteManager.instance.voteId) {
                return rejectInstigator(interaction, "This vote is no longer active.");
            }
        } catch (error) {
            Logger.error(`Error parsing button custom ID: ${error}`);
            return rejectInstigator(interaction, "An error occurred while processing your vote. Please try again later.");
        }


        let voteOutput = await VoteManager.instance.addVote(dbUser);

        switch (voteOutput) {
            case "voteAdded":
                await interaction.reply({
                    content: `Your vote has been processed.`,
                    flags: [MessageFlags.Ephemeral]
                });
                break;
            case "alreadyVoted":
                return rejectInstigator(interaction, "You have already voted in this vote.");
            case "ineligble":
                Logger.warn(`${instigator.user.username} (${instigator.id}) attempted to vote while no vote is active.`);
                return rejectInstigator(interaction, "There is no active vote at the moment.");
            default:
                Logger.error(`Unexpected vote output: ${voteOutput}`);
                return rejectInstigator(interaction, "An unexpected error occurred while processing your vote.");
                
        }
    }
};

export default action;