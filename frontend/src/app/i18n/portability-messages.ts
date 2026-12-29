export const portabilityEn = {
  'portability.unconfirmed':
    'Vault could not confirm the result. Reopen Vault and check your data before starting a new import or restore.',
  'portability.close': 'Close',
  'portability.title': 'Backups and transfer',
  'portability.import': 'Import data',
  'portability.date': 'Exported {date}',
  'portability.empty_installation': 'Import this backup into Vault?',
  'portability.matching_profiles': 'Changes missing from this file will be lost.',
  'portability.overlapping_profiles':
    'Only some profiles match. The backup will replace all current data, including profiles absent from the file.',
  'portability.disjoint_profiles':
    'These profiles belong to a different Vault installation. Continue only if you intend to replace all current data.',
  'portability.recovery':
    'Restore this backup into a new database and keep the previous database files on this device.',
  'portability.recoveryTitle': 'Recover your Vault data',
  'portability.recoveryHelp':
    'Vault could not open the active database. You can restore a verified backup and keep the existing files.',
  'portability.recovered': 'Recovery complete. Close and reopen Vault to use the restored data.',
  'portability.typeConfirmation': 'Type VAULT to confirm',
  'portability.restore': 'Restore backup',
  'portability.local': 'Local backups',
  'portability.total': { one: '{count} backup · {size}', other: '{count} backups · {size}' },
  'portability.automatic': 'Automatic backups',
  'portability.transfer': 'Data transfer',
  'portability.transferHelp': 'Transfer your current data to another Vault installation.',
  'portability.exportBackup': 'Export backup',
  'portability.previewImport': 'Import preview',
  'portability.confirmImport': 'Import selected data',
  'portability.externalSource': 'Selected file',
  'portability.works': 'Works',
  'portability.entries': 'Library entries',
  'portability.covers': 'Covers',
  'portability.noBackups': 'No local backups yet.',
  'portability.create': 'Create a backup',
  'portability.manual': 'Manual',
  'portability.daily': 'Daily',
  'portability.safety': 'Safety',
  'portability.dailyEnabled': 'Daily backups',
  'portability.lastDaily': 'Last daily backup: {date}',
  'portability.checking':
    'Vault needs another check to verify your daily backups. It will continue automatically.',
  'portability.retry':
    'Daily backup postponed. Vault could not access the files it needs and will try again.',
  'portability.unverified':
    'Vault could not verify that you have a usable daily backup. It will try again.',
  'portability.replaced': 'Vault created a new daily backup. The previous files were kept.',
  'portability.unprotected':
    'Vault could not confirm that automatic cleanup is safe. Keep your backup files.',
  'portability.conflict':
    'A daily backup does not match its file name. Cleanup is suspended. Keep the files. A preview cannot resolve this mismatch.',
  'portability.dailyFailed': 'Vault could not complete its latest daily backup.',
  'portability.paused': 'Daily backups are off. Cleanup is paused until you turn them back on.',
  'portability.review':
    'Vault cannot safely choose which copies to remove. Keep them and check your daily backups before making changes.',
  'portability.capacity':
    'Too many daily backups for automatic cleanup. Keep the files and get help checking the archive list.',
  'portability.reference':
    'Cleanup could remove a backup used for the daily check. Keep both versions and check their dates and contents.',
  'portability.damaged':
    'A daily backup failed verification. Keep the files and check which copies can be restored.',
  'portability.inspection':
    'A daily backup still needs verification. Keep the files while cleanup is suspended.',
  'portability.unsupported':
    'A daily backup uses an unsupported format. Keep the files and check which version of Vault created it.',
  'portability.createdPending':
    'Daily backup created. Vault will try to remove older copies later.',
  'portability.savedPending': 'Preference saved. Vault will try to remove older copies later.',
  'portability.pending': 'Cleanup is pending. Vault will try again automatically.',
  'portability.uncertain':
    'Vault could not confirm the backup status. Reopen these settings to check the latest values.',
  'portability.uncertainSave':
    'The save result is uncertain. Check the current preference before changing it again.',
  'portability.saveBusy':
    'Preference not saved. Wait for the current operation to finish and try again.',
  'portability.rejected': 'Preference not saved. Check storage access and try again.',
  'portability.limitWarning':
    'Confirm the displayed limit ({limit}). Vault may then delete older daily backups above this limit when automatic backups are on.',
  'portability.confirmLimit': 'Confirm retention limit',
  'portability.resetLimit':
    'The preference is unreadable. Save a new limit of 3 with daily backups off, then review your settings.',
  'portability.resetAction': 'Save with backups off',
  'portability.retention': 'Daily backups to keep',
  'portability.export': 'Export data',
  'portability.exportHelp': 'Exported data is personal and unencrypted.',
  'portability.exported': 'Export complete.',
  'portability.inspect': 'Inspect backup',
  'portability.remove': 'Delete',
  'portability.removeQuestion': 'Delete this backup permanently?',
  'portability.removeSafetyQuestion': 'Delete this safety backup permanently?',
  'portability.invalid': 'The backup is damaged, incomplete, or invalid.',
  'portability.incompatible': 'This backup format is incompatible with this version of Vault.',
  'portability.deleteUnconfirmed':
    'Backup deletion could not be confirmed. Reopen these settings to check the list before trying again.',
  'portability.changed': 'The destination changed or the preview expired. Select the backup again.',
  'portability.failed':
    'Vault could not complete the operation. Check storage access and available space.',
} as const;

export const portabilityFr = {
  'portability.unconfirmed':
    'Vault n’a pas pu confirmer le résultat. Rouvrez Vault et vérifiez vos données avant tout nouvel import ou toute nouvelle restauration.',
  'portability.close': 'Fermer',
  'portability.title': 'Sauvegardes et transfert',
  'portability.import': 'Importer des données',
  'portability.date': 'Exporté le {date}',
  'portability.empty_installation': 'Importer cette sauvegarde dans Vault ?',
  'portability.matching_profiles': 'Les changements absents de ce fichier seront perdus.',
  'portability.overlapping_profiles':
    'Seuls certains profils correspondent. La sauvegarde remplacera toutes les données actuelles, y compris les profils absents du fichier.',
  'portability.disjoint_profiles':
    'Ces profils proviennent d’une autre installation de Vault. Poursuivez uniquement si vous souhaitez remplacer toutes les données actuelles.',
  'portability.recovery':
    'Restaurez cette sauvegarde dans une nouvelle base et conservez les anciens fichiers sur cet appareil.',
  'portability.recoveryTitle': 'Récupérer vos données Vault',
  'portability.recoveryHelp':
    'Vault n’a pas pu ouvrir la base active. Vous pouvez restaurer une sauvegarde vérifiée et conserver les fichiers existants.',
  'portability.recovered':
    'Récupération terminée. Fermez puis rouvrez Vault pour retrouver les données restaurées.',
  'portability.typeConfirmation': 'Saisissez VAULT pour confirmer',
  'portability.restore': 'Restaurer la sauvegarde',
  'portability.local': 'Sauvegardes locales',
  'portability.total': {
    one: '{count} sauvegarde · {size}',
    other: '{count} sauvegardes · {size}',
  },
  'portability.automatic': 'Sauvegardes automatiques',
  'portability.transfer': 'Transfert des données',
  'portability.transferHelp':
    'Transférez vos données actuelles vers une autre installation de Vault.',
  'portability.exportBackup': 'Exporter la sauvegarde',
  'portability.previewImport': 'Aperçu de l’import',
  'portability.confirmImport': 'Importer les données',
  'portability.externalSource': 'Fichier sélectionné',
  'portability.works': 'Œuvres',
  'portability.entries': 'Entrées de bibliothèque',
  'portability.covers': 'Couvertures',
  'portability.noBackups': 'Aucune sauvegarde locale pour le moment.',
  'portability.create': 'Créer une sauvegarde',
  'portability.manual': 'Manuelle',
  'portability.daily': 'Quotidienne',
  'portability.safety': 'Sécurité',
  'portability.dailyEnabled': 'Sauvegardes quotidiennes',
  'portability.lastDaily': 'Dernière sauvegarde quotidienne : {date}',
  'portability.checking':
    'La vérification des sauvegardes quotidiennes se poursuivra automatiquement au prochain contrôle.',
  'portability.retry':
    'Sauvegarde quotidienne différée. Vault ne peut pas accéder aux fichiers nécessaires et réessaiera automatiquement.',
  'portability.unverified':
    'Vault ne peut pas confirmer qu’une sauvegarde quotidienne est utilisable. Une nouvelle vérification est prévue.',
  'portability.replaced':
    'Vault a créé une nouvelle sauvegarde quotidienne et conservé les fichiers précédents.',
  'portability.unprotected':
    'Vault ne peut pas confirmer que le nettoyage automatique est sûr. Conservez vos sauvegardes.',
  'portability.conflict':
    'Le contenu d’une sauvegarde quotidienne ne correspond pas à son nom. Nettoyage suspendu. Conservez les fichiers. Un aperçu ne résout pas ce problème.',
  'portability.dailyFailed': 'Vault n’a pas pu terminer sa dernière sauvegarde quotidienne.',
  'portability.paused':
    'Les sauvegardes quotidiennes sont désactivées. Le nettoyage reprendra à leur réactivation.',
  'portability.review':
    'Vault ne peut pas choisir les copies à supprimer sans risque. Conservez les fichiers et vérifiez vos sauvegardes avant toute modification.',
  'portability.capacity':
    'Trop de sauvegardes quotidiennes pour le nettoyage automatique. Conservez les fichiers et faites-vous aider pour vérifier la liste.',
  'portability.reference':
    'Le nettoyage risquerait de supprimer une copie utilisée pour le contrôle quotidien. Conservez les deux versions et vérifiez leurs dates et leur contenu.',
  'portability.damaged':
    'Une sauvegarde quotidienne a échoué à la vérification. Conservez les fichiers et vérifiez quelles copies peuvent être restaurées.',
  'portability.inspection':
    'Une sauvegarde quotidienne reste à vérifier. Conservez les fichiers pendant la suspension du nettoyage.',
  'portability.unsupported':
    'Le format d’une sauvegarde quotidienne est incompatible. Conservez les fichiers et vérifiez quelle version de Vault l’a créée.',
  'portability.createdPending':
    'Sauvegarde quotidienne créée. Vault réessaiera de supprimer les anciennes copies plus tard.',
  'portability.savedPending':
    'Préférence enregistrée. Vault réessaiera de supprimer les anciennes copies plus tard.',
  'portability.pending': 'Nettoyage en attente. Vault réessaiera automatiquement.',
  'portability.uncertain':
    'Vault n’a pas pu confirmer l’état des sauvegardes. Rouvrez ces paramètres pour vérifier les valeurs actuelles.',
  'portability.uncertainSave':
    'Enregistrement incertain. Vérifiez la préférence actuelle avant de la modifier à nouveau.',
  'portability.saveBusy':
    'Enregistrement refusé. Attendez la fin de l’opération en cours et réessayez.',
  'portability.rejected': 'Préférence non enregistrée. Vérifiez l’accès au stockage et réessayez.',
  'portability.limitWarning':
    'Confirmez la limite affichée ({limit}). Si les sauvegardes quotidiennes sont activées, Vault pourra supprimer les anciennes copies qui dépassent cette limite.',
  'portability.confirmLimit': 'Confirmer la limite de conservation',
  'portability.resetLimit':
    'La préférence est illisible. Enregistrez une limite de 3 en désactivant les sauvegardes quotidiennes, puis vérifiez vos paramètres.',
  'portability.resetAction': 'Enregistrer avec les sauvegardes désactivées',
  'portability.retention': 'Sauvegardes quotidiennes à conserver',
  'portability.export': 'Exporter les données',
  'portability.exportHelp': 'Les données exportées sont personnelles et non chiffrées.',
  'portability.exported': 'Export terminé.',
  'portability.inspect': 'Consulter la sauvegarde',
  'portability.remove': 'Supprimer',
  'portability.removeQuestion': 'Supprimer définitivement cette sauvegarde ?',
  'portability.removeSafetyQuestion': 'Supprimer définitivement cette sauvegarde de sécurité ?',
  'portability.invalid': 'La sauvegarde est endommagée, incomplète ou invalide.',
  'portability.incompatible':
    'Ce format de sauvegarde est incompatible avec cette version de Vault.',
  'portability.deleteUnconfirmed':
    'Impossible de confirmer la suppression de la sauvegarde. Rouvrez ces paramètres pour vérifier la liste avant de réessayer.',
  'portability.changed':
    'La destination a changé ou l’aperçu a expiré. Sélectionnez de nouveau la sauvegarde.',
  'portability.failed':
    'Vault n’a pas pu terminer l’opération. Vérifiez l’accès au stockage et l’espace disponible.',
} as const;
